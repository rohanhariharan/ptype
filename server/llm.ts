import type { NativeTool } from './toolSchema';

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
  noTools.clear();
  noVision.clear();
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
  noTools.clear();
  noVision.clear();
  save?.(getProvider());
  return getProvider();
}

export interface ChatTurn {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  /** Native tool calls this assistant turn made. A call and its result travel
   *  as a pair so the model can see what it did. */
  toolCalls?: Array<{ id: string; name: string; args: unknown }>;
  /** For role 'tool': the call this turn answers. */
  toolCallId?: string;
  /** For role 'tool': the tool that ran. */
  name?: string;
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
  messages?: ChatTurn[];
  /** Images pasted or dropped into this message, as data URLs or bare base64. */
  images?: string[];
  /** Cancels the provider request (the Stop button / a stopped run). */
  signal?: AbortSignal;
  /** Thinking level 0..4. Local models get a prompt injection; Anthropic and
   *  OpenAI use their native reasoning controls. */
  thinking?: number;
  /** Force native Ollama reasoning off for tool loops that must return JSON. */
  think?: boolean;
  /** Provider-native function tools. Omit to use the text-JSON contract. */
  tools?: NativeTool[];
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

/** Models that rejected native tools once are not asked again this session. */
const noTools = new Set<string>();
const toolKey = (kind: ProviderKind, model: string) => `${kind}:${model}`;

/** A model that refused an image once is never sent another one this session:
 *  the screenshot still reaches it as the written report next to the picture. */
const noVision = new Set<string>();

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
/** Ollama's own default window is tiny (2–4k), so a request is truncated long
 *  before the model's real limit. The window we ask for is the model's own
 *  published length, capped for local models so the KV cache cannot eat the
 *  machine. Cloud models run on Ollama's hardware, so they get the full length.
 *  PTYPE_NUM_CTX overrides everything. */
const ctxCache = new Map<string, number>();

function clampCtx(value: number): number {
  return Math.max(2_048, Math.min(1_048_576, Math.round(value)));
}

export async function ensureContextWindow(model = provider.model): Promise<number> {
  const explicit = Number(process.env.PTYPE_NUM_CTX ?? 0);
  if (explicit > 0) return clampCtx(explicit);
  if (provider.kind !== 'ollama') return clampCtx(hostedContext(model) || 128_000);
  const cached = ctxCache.get(model);
  if (cached) return cached;

  let advertised = 0;
  try {
    const res = await fetch(`${provider.url}/api/show`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ model }),
    });
    if (res.ok) {
      const data = (await res.json()) as { model_info?: Record<string, unknown> };
      for (const [key, value] of Object.entries(data.model_info ?? {})) {
        if (key.endsWith('context_length') && typeof value === 'number' && value > 0) advertised = value;
      }
    }
  } catch {
    /* the server may be starting; fall back below */
  }

  const cloud = /:(cloud|\d+b-cloud)\b|-cloud\b/i.test(model) || /cloud/i.test(model);
  const length = clampCtx(advertised || 32_768);
  const value = cloud ? length : Math.min(length, 32_768);
  ctxCache.set(model, value);
  return value;
}

/** Synchronous fallback for callers that cannot await (tests, health probes). */
export function contextWindow(): number {
  return clampCtx(Number(process.env.PTYPE_NUM_CTX ?? 32_768));
}

function ollamaOptions(
  input: ChatRequest,
  fallback: number,
  numCtx = contextWindow(),
): { num_predict?: number; temperature: number; num_ctx: number } {
  const opts: { num_predict?: number; temperature: number; num_ctx: number } = {
    temperature: 0.7,
    num_ctx: numCtx,
  };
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

export function pipSystemPrompt(name = 'proto Engine', context = ''): string {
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
function userMessages(input: ChatRequest): ChatTurn[] {
  return input.messages && input.messages.length > 0 ? input.messages : [{ role: 'user', content: input.prompt }];
}

/** Split a data URL into the media type and the base64 payload. */
export function splitImage(input: string): { mediaType: string; data: string } {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(input.trim());
  if (match) return { mediaType: match[1], data: match[2] };
  return { mediaType: 'image/png', data: input.trim() };
}

/** Anthropic wants image blocks, not content strings — and its tool results
 *  arrive as content blocks on a user turn, not as tool turns. */
function anthropicMessages(input: ChatRequest) {
  const out: Array<{ role: string; content: unknown }> = [];
  for (const turn of userMessages(input)) {
    if (turn.role === 'tool') {
      const block = { type: 'tool_result', tool_use_id: turn.toolCallId ?? '', content: turn.content };
      const last = out[out.length - 1];
      // Consecutive results belong to one user turn, which is what Anthropic
      // requires when several calls are answered at once.
      if (last && last.role === 'user' && Array.isArray(last.content) && (last.content as Array<{ type?: string }>).every((b) => b.type === 'tool_result')) {
        (last.content as unknown[]).push(block);
      } else {
        out.push({ role: 'user', content: [block] });
      }
      continue;
    }
    if (turn.role === 'assistant' && turn.toolCalls?.length) {
      const blocks: unknown[] = [];
      if (turn.content) blocks.push({ type: 'text', text: turn.content });
      for (const call of turn.toolCalls) {
        blocks.push({ type: 'tool_use', id: call.id, name: call.name, input: call.args ?? {} });
      }
      out.push({ role: 'assistant', content: blocks });
      continue;
    }
    out.push({ role: turn.role, content: turn.content });
  }
  const images = (input.images ?? []).filter(Boolean).slice(0, 4);
  if (!images.length) return out;
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i].role !== 'user') continue;
    out[i] = {
      role: 'user',
      content: [
        { type: 'text', text: String(out[i].content ?? '') || 'What is in this image?' },
        ...images.map((img) => {
          const { mediaType, data } = splitImage(img);
          return { type: 'image', source: { type: 'base64', media_type: mediaType, data } };
        }),
      ],
    };
    break;
  }
  return out;
}

/** OpenAI/Ollama-style message list (system as a message). Images ride on the
 *  last user message only — that is the message the person just sent. */
function messages(input: ChatRequest) {
  const ollama = provider.kind === 'ollama';
  const list: Record<string, unknown>[] = userMessages(input).map((turn) => {
    if (turn.role === 'tool') {
      // Ollama names the tool; the OpenAI shape pairs the result with a call id.
      return ollama
        ? { role: 'tool', tool_name: turn.name, content: turn.content }
        : { role: 'tool', tool_call_id: turn.toolCallId, content: turn.content };
    }
    if (turn.toolCalls?.length) {
      return {
        role: 'assistant',
        content: turn.content ?? '',
        tool_calls: turn.toolCalls.map((call) =>
          ollama
            ? { function: { name: call.name, arguments: call.args ?? {} } }
            : { id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) } },
        ),
      };
    }
    return { role: turn.role, content: turn.content };
  });
  const images = (input.images ?? []).filter(Boolean).slice(0, 4);
  if (images.length) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].role !== 'user') continue;
      const text = String(list[i].content ?? '');
      if (provider.kind === 'ollama') {
        list[i] = { ...list[i], images: images.map((img) => splitImage(img).data) };
      } else {
        list[i] = {
          ...list[i],
          content: [
            { type: 'text', text: text || 'What is in this image?' },
            ...images.map((img) => ({ type: 'image_url', image_url: { url: img.startsWith('data:') ? img : `data:image/png;base64,${img}` } })),
          ],
        };
      }
      break;
    }
  }
  return [{ role: 'system', content: systemOf(input) }, ...list];
}

/**
 * A provider that drops one request is not a dead turn. Retry the ones that
 * never reached the model — a refused connection, 429, a 5xx — with a short
 * backoff. A streaming response is only retried before any bytes were read, so
 * a retry can never duplicate output the person already saw.
 */
async function requestWithRetry(url: string, init: RequestInit, attempts = 3): Promise<Response> {
  let last: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, init);
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt === attempts || init.signal?.aborted) return res;
      // Drain the body so the socket can be reused.
      try {
        await res.text();
      } catch {
        /* the body was already gone */
      }
    } catch (err) {
      if (init.signal?.aborted) throw err;
      last = err;
      if (attempt === attempts) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** (attempt - 1)));
  }
  throw last instanceof Error ? last : new Error(String(last));
}

function headers(target: ProviderConfig = provider): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (target.kind === 'anthropic') {
    h['anthropic-version'] = '2023-06-01';
    if (target.apiKey) h['x-api-key'] = target.apiKey;
  } else if (target.apiKey) {
    h.authorization = `Bearer ${target.apiKey}`;
  }
  return h;
}

/** One-shot completion. */
export async function chat(input: ChatRequest): Promise<string> {
  const model = input.model ?? provider.model;
  const numCtx = await ensureContextWindow(model);

  if (provider.kind === 'anthropic') {
    const res = await requestWithRetry(`${provider.url}/v1/messages`, {
      method: 'POST',
      headers: headers(),
      signal: input.signal,
      body: JSON.stringify({
        model,
        ...(input.thinking != null
          ? { thinking: { type: 'enabled', budget_tokens: thinkingBudget(input.thinking) }, max_tokens: anthropicTokens(input) }
          : { max_tokens: anthropicTokens(input), temperature: 0.7 }),
        system: [{ type: 'text', text: systemOf(input), cache_control: { type: 'ephemeral' } }],
        messages: anthropicMessages(input),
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
    const res = await requestWithRetry(`${provider.url}/v1/chat/completions`, {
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
  const res = await requestWithRetry(`${provider.url}/api/chat`, {
    method: 'POST',
    headers: headers(),
    signal: input.signal,
    body: JSON.stringify({
      model,
      stream: false,
      messages: messages(input),
      options: ollamaOptions(input, 500, numCtx),
      ...(think !== undefined ? { think } : {}),
    }),
  });
  if (!res.ok) throw new Error(`ollama ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content?.trim() ?? '';
}

function parseToolArgs(value: unknown): unknown {
  if (typeof value !== 'string') return value ?? {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

/** One-shot completion that can return a provider-native tool call. */
export async function chatTool(
  input: ChatRequest,
): Promise<{ text: string; call?: { name: string; args: unknown }; usage?: { prompt: number; completion: number; cacheRead?: number; cacheWrite?: number } }> {
  const model = input.model ?? provider.model;
  const kind = provider.kind;
  const numCtx = await ensureContextWindow(model);
  if (kind === 'anthropic' || !input.tools?.length || noTools.has(toolKey(kind, model))) {
    return { text: await chat(input) };
  }
  const think = kind === 'ollama' ? await ollamaThink(input, model) : undefined;
  const base =
    kind === 'openai'
      ? {
          model,
          messages: messages(input),
          max_tokens: openaiTokens(input),
          ...(input.thinking != null ? { reasoning_effort: reasoningEffort(input.thinking) } : { temperature: 0.7 }),
          tools: input.tools,
          tool_choice: 'auto',
          stream: false,
        }
      : {
          model,
          messages: messages(input),
          options: ollamaOptions(input, 8192, numCtx),
          ...(think !== undefined ? { think } : {}),
          tools: input.tools,
          stream: false,
        };
  const endpoint = kind === 'openai' ? `${provider.url}/v1/chat/completions` : `${provider.url}/api/chat`;
  let res = await requestWithRetry(endpoint, { method: 'POST', headers: headers(), signal: input.signal, body: JSON.stringify(base) });
  if (!res.ok && res.status === 400) {
    // The model or gateway does not accept tools; keep the text contract.
    noTools.add(toolKey(kind, model));
    const { tools: _tools, tool_choice: _choice, ...without } = base as Record<string, unknown>;
    res = await requestWithRetry(endpoint, { method: 'POST', headers: headers(), signal: input.signal, body: JSON.stringify(without) });
  }
  if (!res.ok) throw new Error(`${kind} ${res.status} ${res.statusText}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string; tool_calls?: Array<{ function?: { name?: string; arguments?: unknown } }> } }>;
    message?: { content?: string; tool_calls?: Array<{ function?: { name?: string; arguments?: unknown } }> };
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      prompt_eval_count?: number;
      eval_count?: number;
      prompt_tokens_details?: { cached_tokens?: number };
    };
  };
  const message = kind === 'openai' ? data.choices?.[0]?.message : data.message;
  const first = message?.tool_calls?.[0]?.function;
  const prompt = Number(data.usage?.prompt_tokens ?? data.usage?.prompt_eval_count ?? 0);
  const completion = Number(data.usage?.completion_tokens ?? data.usage?.eval_count ?? 0);
  const cacheRead = Number(data.usage?.prompt_tokens_details?.cached_tokens ?? 0);
  return {
    text: (message?.content ?? '').trim(),
    ...(first?.name ? { call: { name: first.name, args: parseToolArgs(first.arguments) } } : {}),
    ...(prompt || completion ? { usage: { prompt, completion, cacheRead } } : {}),
  };
}

/** Streaming completion: yields tokens as they are generated. */
export async function* chatStream(input: ChatRequest): AsyncGenerator<string> {
  const model = input.model ?? provider.model;
  const kind = provider.kind;
  const numCtx = await ensureContextWindow(model);

  const endpoint =
    kind === 'anthropic' ? `${provider.url}/v1/messages` : kind === 'openai' ? `${provider.url}/v1/chat/completions` : `${provider.url}/api/chat`;
  const think = kind === 'ollama' ? await ollamaThink(input, model) : undefined;
  const useTools = !!input.tools?.length && kind !== 'anthropic' && !noTools.has(toolKey(kind, model));
  const toolBody =
    useTools
      ? kind === 'openai'
        ? { tools: input.tools, tool_choice: 'auto' }
        : { tools: input.tools }
      : {};
  const body =
    kind === 'anthropic'
      ? {
          model,
          ...(input.thinking != null
            ? { thinking: { type: 'enabled', budget_tokens: thinkingBudget(input.thinking) }, max_tokens: anthropicTokens(input) }
            : { max_tokens: anthropicTokens(input), temperature: 0.7 }),
          system: [{ type: 'text', text: systemOf(input), cache_control: { type: 'ephemeral' } }],
          messages: anthropicMessages(input),
          stream: true,
        }
      : kind === 'openai'
        ? {
            model,
            messages: messages(input),
            max_tokens: openaiTokens(input),
            ...(input.thinking != null ? { reasoning_effort: reasoningEffort(input.thinking) } : { temperature: 0.7 }),
            ...toolBody,
            stream: true,
          }
        : {
            model,
            stream: true,
            messages: messages(input),
            options: ollamaOptions(input, 512, numCtx),
            ...(think !== undefined ? { think } : {}),
            ...toolBody,
          };

  let res = await requestWithRetry(endpoint, { method: 'POST', headers: headers(), signal: input.signal, body: JSON.stringify(body) });
  if (!res.ok && res.status === 400 && useTools) {
    // A provider that does not understand tools still gets the text contract.
    noTools.add(toolKey(kind, model));
    const { tools: _tools, tool_choice: _choice, ...without } = body as Record<string, unknown>;
    res = await requestWithRetry(endpoint, { method: 'POST', headers: headers(), signal: input.signal, body: JSON.stringify(without) });
  }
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
  /** A provider-native function call, already parsed. `id` is the provider's
   *  own call id when it gives one, so the result can answer the right call. */
  toolCall?: { id?: string; name: string; args: unknown };
  /** Real token counts for this call, when the provider reports them. */
  usage?: { prompt: number; completion: number; cacheRead?: number; cacheWrite?: number };
}

/** Streaming completion that separates a model's hidden reasoning ("think")
 *  from its actual output ("token"). Ollama, Anthropic extended thinking and
 *  OpenAI-style reasoning are all handled. */
export async function* streamChunks(input: ChatRequest): AsyncGenerator<StreamChunk> {
  const model = input.model ?? provider.model;
  const kind = provider.kind;
  const numCtx = await ensureContextWindow(model);
  const endpoint =
    kind === 'anthropic' ? `${provider.url}/v1/messages` : kind === 'openai' ? `${provider.url}/v1/chat/completions` : `${provider.url}/api/chat`;
  const think = kind === 'ollama' ? await ollamaThink(input, model) : undefined;
  const useTools = !!input.tools?.length && kind !== 'anthropic' && !noTools.has(toolKey(kind, model));
  const toolBody =
    useTools
      ? kind === 'openai'
        ? { tools: input.tools, tool_choice: 'auto' }
        : { tools: input.tools }
      : {};
  // A model known to choke on pictures still gets the tool's written report;
  // the screenshots simply stop riding along.
  const vision = !!input.images?.length && !noVision.has(toolKey(kind, model));
  const buildBody = (withImages: boolean) => {
    const req: ChatRequest = withImages ? input : { ...input, images: undefined };
    return kind === 'anthropic'
      ? {
          model,
          ...(req.thinking != null
            ? { thinking: { type: 'enabled', budget_tokens: thinkingBudget(req.thinking) }, max_tokens: anthropicTokens(req) }
            : { max_tokens: anthropicTokens(req), temperature: 0.7 }),
          system: [{ type: 'text', text: systemOf(req), cache_control: { type: 'ephemeral' } }],
          messages: anthropicMessages(req),
          stream: true,
        }
      : kind === 'openai'
        ? {
            model,
            messages: messages(req),
            max_tokens: openaiTokens(req),
            ...(req.thinking != null ? { reasoning_effort: reasoningEffort(req.thinking) } : { temperature: 0.7 }),
            ...toolBody,
            stream: true,
            stream_options: { include_usage: true },
          }
        : {
            model,
            stream: true,
            messages: messages(req),
            options: ollamaOptions(req, 512, numCtx),
            ...(think !== undefined ? { think } : {}),
            ...toolBody,
          };
  };
  const body = buildBody(vision);

  let res = await requestWithRetry(endpoint, { method: 'POST', headers: headers(), signal: input.signal, body: JSON.stringify(body) });
  if (!res.ok && vision && (res.status === 400 || res.status === 415 || res.status === 422)) {
    // This model cannot read a picture. Remember that and resend the words.
    noVision.add(toolKey(kind, model));
    res = await requestWithRetry(endpoint, {
      method: 'POST',
      headers: headers(),
      signal: input.signal,
      body: JSON.stringify(buildBody(false)),
    });
  }
  if (!res.ok && res.status === 400 && useTools) {
    // A provider that does not understand tools still gets the text contract.
    noTools.add(toolKey(kind, model));
    const { tools: _tools, tool_choice: _choice, ...without } = body as Record<string, unknown>;
    res = await requestWithRetry(endpoint, { method: 'POST', headers: headers(), signal: input.signal, body: JSON.stringify(without) });
  }
  if (!res.ok || !res.body) throw new Error(`${kind} ${res.status} ${res.statusText}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const native = new Map<number, { id: string; name: string; args: string }>();
  let callSeq = 0;
  const takeNative = () => {
    const out = [...native.values()].filter((call) => call.name);
    native.clear();
    return out.map((call) => ({ ...call, id: call.id || `call_${++callSeq}` }));
  };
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
      if (payload === '[DONE]') {
        for (const call of takeNative()) yield { toolCall: { id: call.id, name: call.name, args: parseToolArgs(call.args) } };
        return;
      }
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(payload) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (kind === 'anthropic') {
        const type = obj.type as string;
        if (type === 'message_start') {
          const start = (obj.message as {
            usage?: {
              input_tokens?: number;
              output_tokens?: number;
              cache_read_input_tokens?: number;
              cache_creation_input_tokens?: number;
            };
          } | undefined)?.usage;
          if (start) {
            yield {
              usage: {
                prompt: Number(start.input_tokens ?? 0),
                completion: Number(start.output_tokens ?? 0),
                cacheRead: Number(start.cache_read_input_tokens ?? 0),
                cacheWrite: Number(start.cache_creation_input_tokens ?? 0),
              },
            };
          }
        } else if (type === 'message_delta') {
          const out = (obj.usage as { output_tokens?: number } | undefined)?.output_tokens;
          if (typeof out === 'number') yield { usage: { prompt: 0, completion: out } };
        } else if (type === 'content_block_delta') {
          const delta = obj.delta as { type?: string; text?: string; thinking?: string } | undefined;
          if (delta?.type === 'thinking_delta' && delta.thinking) yield { think: delta.thinking };
          else if (delta?.text) yield { token: delta.text };
        } else if (type === 'message_stop') {
          return;
        }
      } else if (kind === 'openai') {
        const counts = (obj as {
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            prompt_tokens_details?: { cached_tokens?: number };
          };
        }).usage;
        if (counts) {
          yield {
            usage: {
              prompt: Number(counts.prompt_tokens ?? 0),
              completion: Number(counts.completion_tokens ?? 0),
              cacheRead: Number(counts.prompt_tokens_details?.cached_tokens ?? 0),
            },
          };
        }
        const choice = (obj as {
          choices?: Array<{
            delta?: {
              content?: string;
              reasoning_content?: string;
              tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }>;
            };
            finish_reason?: string;
          }>;
        }).choices?.[0];
        const delta = choice?.delta;
        if (delta?.reasoning_content) yield { think: delta.reasoning_content };
        if (delta?.content) yield { token: delta.content };
        for (const call of delta?.tool_calls ?? []) {
          const index = call.index ?? 0;
          const entry = native.get(index) ?? { id: '', name: '', args: '' };
          if (call.id) entry.id = call.id;
          if (call.function?.name) entry.name += call.function.name;
          if (call.function?.arguments) entry.args += call.function.arguments;
          native.set(index, entry);
        }
        if (choice?.finish_reason === 'tool_calls') {
          for (const call of takeNative()) yield { toolCall: { id: call.id, name: call.name, args: parseToolArgs(call.args) } };
        }
      } else {
        const msg = (obj as {
          message?: {
            content?: string;
            thinking?: string;
            tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: unknown } }>;
          };
        }).message;
        if (msg?.thinking) yield { think: msg.thinking };
        if (msg?.content) yield { token: msg.content };
        for (const call of msg?.tool_calls ?? []) {
          if (call.function?.name) {
            // Ollama does not send a call id; one is made so the result can
            // still be tied back to the call it answers.
            yield {
              toolCall: {
                id: call.id || `call_${++callSeq}`,
                name: call.function.name,
                args: parseToolArgs(call.function.arguments),
              },
            };
          }
        }
        if ((obj as { done?: boolean }).done) {
          const final = obj as {
            prompt_eval_count?: number;
            eval_count?: number;
            prompt_eval_cached_count?: number;
          };
          yield {
            usage: {
              prompt: Number(final.prompt_eval_count ?? 0),
              completion: Number(final.eval_count ?? 0),
              // Ollama reports how much of the prompt it served from its KV
              // cache. Without this every cached token looks freshly billed.
              cacheRead: Number(final.prompt_eval_cached_count ?? 0),
            },
          };
          return;
        }
      }
    }
  }
  for (const call of takeNative()) yield { toolCall: { id: call.id, name: call.name, args: parseToolArgs(call.args) } };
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
  // cloud (run remotely, no download) — checked against the registry, so the
  // picker never offers a tag that fails with "manifest does not exist".
  'kimi-k3.1-pro:cloud',
  'deepseek-v4-pro:cloud',
  'kimi-k3:cloud',
  'glm-5.3:cloud',
  'nemotron-3-ultra:cloud',
  'gpt-oss:120b-cloud',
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
  // The same number the request asks for, so the dial matches reality.
  return ensureContextWindow(provider.model);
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
    return namesIn(await res.json());
  } catch {
    return [];
  }
}

function namesIn(data: { models?: Array<{ name?: string }>; data?: Array<{ id?: string }> }): string[] {
  return (data.models ?? [])
    .map((m) => m.name ?? '')
    .concat((data.data ?? []).map((m) => m.id ?? ''))
    .filter(Boolean);
}

export interface ModelProbe {
  /** True when the endpoint answered at all — an empty catalogue still counts. */
  ok: boolean;
  models: string[];
  /** Why it didn't answer, when it didn't. */
  error?: string;
  /** Whether a key went out with the request, so a 401 can be described. */
  usedKey: boolean;
  ms: number;
}

/** What one endpoint offers, without adopting it as the active provider.
 *
 *  This is what lets a settings page show the models behind a choice before
 *  the choice is saved. A key is only borrowed from the live provider when the
 *  probe is aimed at that same address, so a stored secret is never sent
 *  somewhere new just because the page asked. */
export async function probeModels(target: Partial<ProviderConfig>): Promise<ModelProbe> {
  const kind: ProviderKind =
    target.kind === 'openai' || target.kind === 'anthropic' || target.kind === 'ollama' ? target.kind : provider.kind;
  const url = (target.url || provider.url || '').replace(/\/+$/, '');
  const sameAsLive = kind === provider.kind && url === provider.url.replace(/\/+$/, '');
  const apiKey = target.apiKey || (sameAsLive ? provider.apiKey : undefined);
  const t0 = Date.now();
  try {
    const res = await fetch(kind === 'ollama' ? `${url}/api/tags` : `${url}/v1/models`, {
      headers: headers({ kind, url, model: '', apiKey }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return {
        ok: false,
        models: [],
        error: `The endpoint answered ${res.status}.`,
        usedKey: Boolean(apiKey),
        ms: Date.now() - t0,
      };
    }
    return { ok: true, models: namesIn(await res.json()), usedKey: Boolean(apiKey), ms: Date.now() - t0 };
  } catch (err) {
    return { ok: false, models: [], error: (err as Error).message, usedKey: Boolean(apiKey), ms: Date.now() - t0 };
  }
}

/** Turn a plain description into a short project title (2-6 words). */
export async function generateTitle(description: string, signal?: AbortSignal): Promise<string> {
  const clean = (description ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Untitled project';
  try {
    const text = await chat({
      prompt: `Name this project in 2 to 5 words, title case, no quotes, no trailing period, no emoji. Name the subject and the artifact, like "Ember & Oak Coffee Site". Do not start with Build, Create, Make or Design.\n\nProject: ${clean}`,
      system: 'You name projects. Reply with only the title, nothing else.',
      numPredict: 40,
      signal,
    });
    const words = text
      .split('\n')[0]
      .replace(/^\s*title\s*[:\-]\s*/i, '')
      .replace(/^["'`#*\-\s]+|["'`.!?\s]+$/g, '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 6);
    const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'for', 'with', 'of', 'to', 'in', 'on', 'at', 'by']);
    while (words.length > 1 && STOP.has(words[words.length - 1].toLowerCase())) words.pop();
    if (words.length > 1 && /^(build|create|make|design)$/i.test(words[0])) words.shift();
    const title = words.join(' ').slice(0, 60).trim();
    if (title && title.split(/\s+/).length >= 2) return title;
  } catch {
    /* offline — fall back to the words themselves */
  }
  return deriveTitle(clean);
}

/** Name a chat from its first exchange. Returns "" when the model is offline. */
export async function generateChatTitle(user: string, assistant: string): Promise<string> {
  const first = (user ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
  const reply = (assistant ?? '').replace(/\s+/g, ' ').trim().slice(0, 900);
  if (!first && !reply) return '';
  try {
    const text = await chat({
      prompt: `Name this chat in 2 to 5 words, title case, no quotes, no trailing period, no emoji. Base it on the first exchange between the person and the agent. Do not start with "Chat" or "Conversation".\n\nPerson: ${first}\n\nAgent: ${reply}`,
      system: 'You name chats. Reply with only the title, nothing else.',
      numPredict: 32,
    });
    const words = text
      .split('\n')[0]
      .replace(/^\s*(title|chat)\s*[:\-]\s*/i, '')
      .replace(/^["'`#*\-\s]+|["'`.!?\s]+$/g, '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 6);
    const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'for', 'with', 'of', 'to', 'in', 'on', 'at', 'by']);
    while (words.length > 1 && STOP.has(words[words.length - 1].toLowerCase())) words.pop();
    if (words.length > 1 && /^(chat|conversation|discussion)$/i.test(words[0])) words.shift();
    const title = words.join(' ').slice(0, 60).trim();
    if (title && title.split(/\s+/).length >= 2) return title;
  } catch {
    /* offline or provider failure — caller falls back to the first message */
  }
  return '';
}

/** Best-effort title when no model is reachable. */
function deriveTitle(description: string): string {
  const words = description.replace(/[^a-zA-Z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6);
  const title = words.join(' ');
  return title ? title.charAt(0).toUpperCase() + title.slice(1) : 'Untitled project';
}
