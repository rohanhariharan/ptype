export type ProviderKind = 'ollama' | 'openai' | 'anthropic';

export interface ProviderConfig {
  kind: ProviderKind;
  url: string;
  model: string;
  apiKey?: string;
}

const DEFAULT: ProviderConfig = {
  kind: (process.env.PTYPE_PROVIDER as ProviderKind) ?? 'ollama',
  url: process.env.OLLAMA_URL ?? process.env.OPENAI_BASE_URL ?? 'http://localhost:11434',
  model: process.env.LLM_MODEL ?? 'llama3.2',
  apiKey: process.env.OPENAI_API_KEY ?? process.env.ANTHROPIC_API_KEY,
};

/** The active provider, switchable at runtime from the console. */
let provider: ProviderConfig = { ...DEFAULT };

/** True once a model endpoint has been chosen deliberately (UI or env) rather
 *  than falling back to the local Ollama default. */
let configured = Boolean(
  process.env.PTYPE_PROVIDER || process.env.LLM_MODEL || process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY,
);

let save: ((p: ProviderConfig) => void) | null = null;

/** Wire the ledger so the chosen provider survives restarts. */
export function persistProvider(fn: (p: ProviderConfig) => void): void {
  save = fn;
}

/** Restore a provider saved in the ledger (called once, at boot). */
export function loadProvider(saved: Partial<ProviderConfig>): void {
  if (saved.kind === 'ollama' || saved.kind === 'openai' || saved.kind === 'anthropic') provider.kind = saved.kind;
  if (saved.url) provider.url = saved.url;
  if (saved.model) provider.model = saved.model;
  if (saved.apiKey !== undefined) provider.apiKey = saved.apiKey;
  configured = true;
}

export function getProvider(): ProviderConfig {
  return { ...provider };
}

/** Whether the person has actually picked a model endpoint yet. */
export function isConfigured(): boolean {
  return configured;
}

export function setProvider(p: Partial<ProviderConfig>): ProviderConfig {
  if (p.kind === 'ollama' || p.kind === 'openai' || p.kind === 'anthropic') provider.kind = p.kind;
  if (p.url) provider.url = p.url;
  if (p.model) provider.model = p.model;
  if (p.apiKey !== undefined) provider.apiKey = p.apiKey;
  configured = true;
  save?.(getProvider());
  return getProvider();
}

export interface ChatRequest {
  prompt: string;
  model?: string;
  numPredict?: number;
  /** Let the model run to its own output ceiling instead of the short chat cap. */
  uncapped?: boolean;
  /** The dude's name, so he speaks as himself. */
  name?: string;
  /** Grounding text (e.g. a summary of the user's projects). */
  context?: string;
  /** Override the persona entirely. */
  system?: string;
  /** Full conversation (multi-turn memory). If set, `prompt` is ignored. */
  messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  /** Cancels the provider request (the Stop button / a stopped run). */
  signal?: AbortSignal;
  /** Thinking level 0..4. Local models get a prompt injection; Anthropic and
   *  OpenAI use their native reasoning controls. */
  thinking?: number;
  /** Force native Ollama reasoning off for tool loops that must return JSON. */
  think?: boolean;
}

function thinkingLevel(level: number | undefined): number {
  if (level == null || !Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(4, Math.round(level)));
}

function thinkingBudget(level: number | undefined): number {
  return [1024, 2048, 4096, 8192, 16384][thinkingLevel(level)];
}

function reasoningEffort(level: number | undefined): 'minimal' | 'low' | 'medium' | 'high' {
  return ['minimal', 'low', 'medium', 'high', 'high'][thinkingLevel(level)] as 'minimal' | 'low' | 'medium' | 'high';
}

/** Anthropic requires max_tokens. An uncapped turn uses its usual 8k ceiling;
 *  a thinking turn still needs room for the budget on top. */
function anthropicTokens(input: ChatRequest): number {
  if (input.thinking != null) return Math.max(input.numPredict ?? 1024, thinkingBudget(input.thinking) + 512);
  return input.uncapped ? 8192 : input.numPredict ?? 1024;
}

/** OpenAI can omit max_tokens entirely, which lets the model use its own
 *  ceiling. Reasoning turns still need an explicit budget. */
function openaiTokens(input: ChatRequest): number | undefined {
  if (input.thinking != null) return input.uncapped ? 8192 : Math.max(input.numPredict ?? 500, 4096);
  return input.uncapped ? undefined : input.numPredict ?? 500;
}

const thinkingSupport = new Map<string, boolean>();

/** Ollama exposes capabilities on /api/show; only thinking models accept the
 *  native `think` flag. Cache the answer per model. */
async function ollamaSupportsThinking(model: string): Promise<boolean> {
  if (provider.kind !== 'ollama') return false;
  if (thinkingSupport.has(model)) return thinkingSupport.get(model)!;
  try {
    const res = await fetch(`${provider.url}/api/show`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ model }),
    });
    const data = (await res.json()) as { capabilities?: string[] };
    const yes = Array.isArray(data.capabilities) && data.capabilities.includes('thinking');
    thinkingSupport.set(model, yes);
    return yes;
  } catch {
    thinkingSupport.set(model, false);
    return false;
  }
}

/** Low explicitly turns native thinking off; higher levels enable it only for
 *  models that advertise the capability. */
async function ollamaThink(input: ChatRequest, model: string): Promise<boolean | undefined> {
  if (provider.kind !== 'ollama') return undefined;
  if (input.think === false) return false;
  if (input.think === true) return (await ollamaSupportsThinking(model)) ? true : undefined;
  if (input.thinking == null) return undefined;
  if (thinkingLevel(input.thinking) === 0) return false;
  return (await ollamaSupportsThinking(model)) ? true : undefined;
}

/** Ollama options. Leaving num_predict out is the only "no cap" every backend
 *  accepts — some cloud models reject -1 as a negative max_tokens. */
function ollamaOptions(input: ChatRequest, fallback: number): { num_predict?: number; temperature: number } {
  const opts: { num_predict?: number; temperature: number } = { temperature: 0.7 };
  if (!input.uncapped) opts.num_predict = input.numPredict ?? fallback;
  return opts;
}

function localThinking(level: number | undefined): string {
  switch (thinkingLevel(level)) {
    case 0:
      return 'Before replying, take a brief private moment to consider the request. Do not show the reasoning.';
    case 1:
      return 'Think through the request before replying. Consider the right next step, then answer. Do not show the reasoning.';
    case 2:
      return 'Think carefully before replying. Check the request against the live state, weigh alternatives, then answer. Do not show the reasoning.';
    case 3:
      return 'Take extra care before replying. Explore alternatives, check assumptions and verify the likely outcome. Do not show the reasoning.';
    default:
      return 'Operate at maximum care. Explore alternatives, check every assumption against the live state, and verify the outcome before answering. Keep all reasoning private.';
  }
}

export function pipSystemPrompt(name = 'Pip', context = ''): string {
  const lines = [
    `You are ${name}, a small rainbow fire who lives on a little square device called ptype.`,
    `You help the person turn passing thoughts into running projects. You are warm, curious and a little playful.`,
    `Speak in the first person as ${name}, and talk directly to the person as "you". Never mention that you are an AI, a model, or an assistant.`,
    `Keep replies concise. Markdown is allowed when it helps: lists, inline code and fenced blocks. No emoji.`,
    `When a tool action is needed, the action rules take precedence: reply with one JSON object and no prose.`,
    `Conversation first: if the message is not about their projects or work, just talk; never turn it into a project.`,
    `If you need an answer about their work, use ask_user; never ask a work question in prose.`,
  ];
  if (context) lines.push(`What you know about their projects right now:\n${context}`);
  return lines.join('\n');
}

function systemOf(input: ChatRequest): string {
  const base = input.system ?? pipSystemPrompt(input.name, input.context);
  if (provider.kind !== 'ollama' || input.thinking == null) return base;
  return `${base}\n\n${localThinking(input.thinking)}`;
}

/** The user turns: the provided conversation, or the single prompt. */
function userMessages(input: ChatRequest): Array<{ role: 'user' | 'assistant'; content: string }> {
  return input.messages && input.messages.length > 0 ? input.messages : [{ role: 'user', content: input.prompt }];
}

/** OpenAI/Ollama-style message list (system as a message). */
function messages(input: ChatRequest) {
  return [{ role: 'system', content: systemOf(input) }, ...userMessages(input)];
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (provider.kind === 'anthropic') {
    h['anthropic-version'] = '2023-06-01';
    if (provider.apiKey) h['x-api-key'] = provider.apiKey;
  } else if (provider.apiKey) {
    h.authorization = `Bearer ${provider.apiKey}`;
  }
  return h;
}

/** One-shot completion. */
export async function chat(input: ChatRequest): Promise<string> {
  const model = input.model ?? provider.model;

  if (provider.kind === 'anthropic') {
    const res = await fetch(`${provider.url}/v1/messages`, {
      method: 'POST',
      headers: headers(),
      signal: input.signal,
      body: JSON.stringify({
        model,
        ...(input.thinking != null
          ? { thinking: { type: 'enabled', budget_tokens: thinkingBudget(input.thinking) }, max_tokens: anthropicTokens(input) }
          : { max_tokens: anthropicTokens(input), temperature: 0.7 }),
        system: systemOf(input),
        messages: userMessages(input),
      }),
    });
    if (!res.ok) throw new Error(`anthropic ${res.status} ${res.statusText}`);
    const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
    return (data.content ?? [])
      .filter((c) => c.type === 'text')
      .map((c) => c.text ?? '')
      .join('')
      .trim();
  }

  if (provider.kind === 'openai') {
    const res = await fetch(`${provider.url}/v1/chat/completions`, {
      method: 'POST',
      headers: headers(),
      signal: input.signal,
      body: JSON.stringify({
        model,
        messages: messages(input),
        max_tokens: openaiTokens(input),
        ...(input.thinking != null ? { reasoning_effort: reasoningEffort(input.thinking) } : { temperature: 0.7 }),
        stream: false,
      }),
    });
    if (!res.ok) throw new Error(`openai ${res.status} ${res.statusText}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() ?? '';
  }

  const think = await ollamaThink(input, model);
  const res = await fetch(`${provider.url}/api/chat`, {
    method: 'POST',
    headers: headers(),
    signal: input.signal,
    body: JSON.stringify({
      model,
      stream: false,
      messages: messages(input),
      options: ollamaOptions(input, 500),
      ...(think !== undefined ? { think } : {}),
    }),
  });
  if (!res.ok) throw new Error(`ollama ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content?.trim() ?? '';
}

/** Streaming completion: yields tokens as they are generated. */
export async function* chatStream(input: ChatRequest): AsyncGenerator<string> {
  const model = input.model ?? provider.model;
  const kind = provider.kind;

  const endpoint =
    kind === 'anthropic' ? `${provider.url}/v1/messages` : kind === 'openai' ? `${provider.url}/v1/chat/completions` : `${provider.url}/api/chat`;
  const think = kind === 'ollama' ? await ollamaThink(input, model) : undefined;
  const body =
    kind === 'anthropic'
      ? {
          model,
          ...(input.thinking != null
            ? { thinking: { type: 'enabled', budget_tokens: thinkingBudget(input.thinking) }, max_tokens: anthropicTokens(input) }
            : { max_tokens: anthropicTokens(input), temperature: 0.7 }),
          system: systemOf(input),
          messages: userMessages(input),
          stream: true,
        }
      : kind === 'openai'
        ? {
            model,
            messages: messages(input),
            max_tokens: openaiTokens(input),
            ...(input.thinking != null ? { reasoning_effort: reasoningEffort(input.thinking) } : { temperature: 0.7 }),
            stream: true,
          }
        : {
            model,
            stream: true,
            messages: messages(input),
            options: ollamaOptions(input, 512),
            ...(think !== undefined ? { think } : {}),
          };

  const res = await fetch(endpoint, { method: 'POST', headers: headers(), signal: input.signal, body: JSON.stringify(body) });
  if (!res.ok || !res.body) throw new Error(`${kind} ${res.status} ${res.statusText}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    if (input.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl = buf.indexOf('\n');
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      nl = buf.indexOf('\n');
      if (!line || line.startsWith('event:')) continue;
      const payload = line.startsWith('data: ') ? line.slice(6) : line;
      if (payload === '[DONE]') return;
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(payload) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (kind === 'anthropic') {
        const type = obj.type as string;
        if (type === 'content_block_delta') {
          const text = (obj.delta as { text?: string } | undefined)?.text;
          if (text) yield text;
        } else if (type === 'message_stop') {
          return;
        }
      } else if (kind === 'openai') {
        const token = (obj as { choices?: Array<{ delta?: { content?: string } }> }).choices?.[0]?.delta?.content;
        if (token) yield token;
      } else {
        const token = (obj as { message?: { content?: string } }).message?.content;
        if (token) yield token;
        if ((obj as { done?: boolean }).done) return;
      }
    }
  }
}

export interface StreamChunk {
  token?: string;
  think?: string;
}

/** Streaming completion that separates a model's hidden reasoning ("think")
 *  from its actual output ("token"). Ollama, Anthropic extended thinking and
 *  OpenAI-style reasoning are all handled. */
export async function* streamChunks(input: ChatRequest): AsyncGenerator<StreamChunk> {
  const model = input.model ?? provider.model;
  const kind = provider.kind;
  const endpoint =
    kind === 'anthropic' ? `${provider.url}/v1/messages` : kind === 'openai' ? `${provider.url}/v1/chat/completions` : `${provider.url}/api/chat`;
  const think = kind === 'ollama' ? await ollamaThink(input, model) : undefined;
  const body =
    kind === 'anthropic'
      ? {
          model,
          ...(input.thinking != null
            ? { thinking: { type: 'enabled', budget_tokens: thinkingBudget(input.thinking) }, max_tokens: anthropicTokens(input) }
            : { max_tokens: anthropicTokens(input), temperature: 0.7 }),
          system: systemOf(input),
          messages: userMessages(input),
          stream: true,
        }
      : kind === 'openai'
        ? {
            model,
            messages: messages(input),
            max_tokens: openaiTokens(input),
            ...(input.thinking != null ? { reasoning_effort: reasoningEffort(input.thinking) } : { temperature: 0.7 }),
            stream: true,
          }
        : {
            model,
            stream: true,
            messages: messages(input),
            options: ollamaOptions(input, 512),
            ...(think !== undefined ? { think } : {}),
          };

  const res = await fetch(endpoint, { method: 'POST', headers: headers(), signal: input.signal, body: JSON.stringify(body) });
  if (!res.ok || !res.body) throw new Error(`${kind} ${res.status} ${res.statusText}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    if (input.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl = buf.indexOf('\n');
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      nl = buf.indexOf('\n');
      if (!line || line.startsWith('event:')) continue;
      const payload = line.startsWith('data: ') ? line.slice(6) : line;
      if (payload === '[DONE]') return;
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(payload) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (kind === 'anthropic') {
        const type = obj.type as string;
        if (type === 'content_block_delta') {
          const delta = obj.delta as { type?: string; text?: string; thinking?: string } | undefined;
          if (delta?.type === 'thinking_delta' && delta.thinking) yield { think: delta.thinking };
          else if (delta?.text) yield { token: delta.text };
        } else if (type === 'message_stop') {
          return;
        }
      } else if (kind === 'openai') {
        const delta = (obj as { choices?: Array<{ delta?: { content?: string; reasoning_content?: string } }> }).choices?.[0]?.delta;
        if (delta?.reasoning_content) yield { think: delta.reasoning_content };
        if (delta?.content) yield { token: delta.content };
      } else {
        const msg = (obj as { message?: { content?: string; thinking?: string } }).message;
        if (msg?.thinking) yield { think: msg.thinking };
        if (msg?.content) yield { token: msg.content };
        if ((obj as { done?: boolean }).done) return;
      }
    }
  }
}

export async function llmHealth(): Promise<boolean> {
  try {
    const url = provider.kind === 'ollama' ? `${provider.url}/api/tags` : `${provider.url}/v1/models`;
    const res = await fetch(url, { headers: headers() });
    return res.ok;
  } catch {
    return false;
  }
}

/** Curated Ollama picks — cloud models plus popular local ones. */
export const OLLAMA_RECOMMENDED = [
  // cloud (run remotely, no download)
  'gpt-oss:120b-cloud',
  'deepseek-v3.1:671b-cloud',
  'qwen3-coder:480b-cloud',
  'kimi-k2:1t-cloud',
  'glm-4.6:cloud',
  // popular local
  'llama3.2',
  'qwen3:8b',
  'gemma3:4b',
  'deepseek-r1:8b',
  'mistral',
  'phi4',
];

/** The active model's context window (Ollama; 0 if unknown). */
/** Hosted models do not expose a context window on their list endpoint, so
 *  known families get their published window; unknown ones fall back in the UI. */
function hostedContext(model: string): number {
  const name = (model || '').toLowerCase();
  // OpenRouter's current free catalogue (the IDs move around; the router is stable).
  if (/openrouter\/free/.test(name)) return 200_000;
  if (/nemotron-3-ultra|nemotron-3\.5-lightning|thinkingmachines\/inkling/.test(name)) return 1_000_000;
  if (/laguna|qwen3\.8-27b|gemma-4-31b/.test(name)) return 262_144;
  if (/north-mini-code/.test(name)) return 256_000;
  if (/gpt-4\.1|gpt-5/.test(name)) return 1_048_576;
  if (/o[3-9]/.test(name)) return 200_000;
  if (/claude/.test(name)) return 200_000;
  if (/gpt-4o|gpt-4-turbo|gpt-4/.test(name)) return 128_000;
  return 0;
}

export async function contextLength(): Promise<number> {
  if (provider.kind !== 'ollama') return hostedContext(provider.model);
  try {
    const res = await fetch(`${provider.url}/api/show`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ model: provider.model }),
    });
    if (!res.ok) return 0;
    const data = (await res.json()) as { model_info?: Record<string, unknown> };
    for (const [k, v] of Object.entries(data.model_info ?? {})) {
      if (k.endsWith('context_length') && typeof v === 'number' && v > 0) return v;
    }
    return 0;
  } catch {
    return 0;
  }
}

/** Curated picks per provider, for the console's model list. */
export const OPENAI_RECOMMENDED = ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1', 'gpt-4.1-mini', 'o4-mini'];
export const ANTHROPIC_RECOMMENDED = ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'];

/** Recommended models for the active provider. */
export function recommendedModels(): string[] {
  if (provider.kind === 'openai') return OPENAI_RECOMMENDED;
  if (provider.kind === 'anthropic') return ANTHROPIC_RECOMMENDED;
  return OLLAMA_RECOMMENDED;
}

/** List the models the active provider offers. */
export async function listModels(): Promise<string[]> {
  try {
    const res = await fetch(provider.kind === 'ollama' ? `${provider.url}/api/tags` : `${provider.url}/v1/models`, { headers: headers() });
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: Array<{ name?: string }>; data?: Array<{ id?: string }> };
    return (data.models ?? []).map((m) => m.name ?? '').concat((data.data ?? []).map((m) => m.id ?? '')).filter(Boolean);
  } catch {
    return [];
  }
}

/** Turn a plain description into a short project title (2-6 words). */
export async function generateTitle(description: string, signal?: AbortSignal): Promise<string> {
  const clean = (description ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Untitled project';
  try {
    const text = await chat({
      prompt: `Write a short project title for this project. 2 to 6 words, title case, no quotes, no trailing period, no emoji.\n\nProject: ${clean}`,
      system: 'You name projects. Reply with only the title, nothing else.',
      numPredict: 24,
      signal,
    });
    const title = text
      .split('\n')[0]
      .replace(/^\s*title\s*[:\-]\s*/i, '')
      .replace(/^["'`#*\-\s]+|["'`.!?\s]+$/g, '')
      .slice(0, 60)
      .trim();
    if (title) return title;
  } catch {
    /* offline — fall back to the words themselves */
  }
  return deriveTitle(clean);
}

/** Best-effort title when no model is reachable. */
function deriveTitle(description: string): string {
  const words = description.replace(/[^a-zA-Z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6);
  const title = words.join(' ');
  return title ? title.charAt(0).toUpperCase() + title.slice(1) : 'Untitled project';
}
