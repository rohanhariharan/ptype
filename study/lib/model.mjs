/**
 * One model call, two provider shapes. The harness only needs chat with
 * native tools, so this stays deliberately small: OpenAI-compatible (OpenAI,
 * OpenRouter, Ollama, vLLM) and Anthropic.
 *
 * The adapter returns one normalised shape:
 *   { text, toolCalls: [{ id, name, args, parseError }], usage, stopReason }
 */

const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504, 529]);

function apiKey(engine) {
  if (engine.apiKey) return engine.apiKey;
  const name = engine.apiKeyEnv;
  return name ? process.env[name] ?? '' : '';
}

function openaiMessages(messages) {
  return messages.map((m) => {
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
        })),
      };
    }
    return { role: m.role, content: m.content };
  });
}

async function post(url, body, headers, timeoutMs, attempt = 0, signal) {
  let res;
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    if (attempt < 3) {
      await new Promise((r) => setTimeout(r, Math.min(8000, 1000 * 2 ** attempt)));
      return post(url, body, headers, timeoutMs, attempt + 1, signal);
    }
    throw new Error(`model request failed: ${err.message}`);
  }
  const text = await res.text();
  if (!res.ok) {
    if (RETRYABLE.has(res.status) && attempt < 3) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || Math.min(8000, 1500 * 2 ** attempt);
      await new Promise((r) => setTimeout(r, wait));
      return post(url, body, headers, timeoutMs, attempt + 1, signal);
    }
    throw new Error(`model ${res.status}: ${text.slice(0, 500)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`model returned non-JSON: ${text.slice(0, 300)}`);
  }
}

async function openaiChat(engine, messages, tools, opts) {
  const url = `${String(engine.url ?? 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
  const body = {
    model: engine.model,
    messages: openaiMessages(messages),
    temperature: opts.temperature ?? 0,
  };
  if (tools.length) {
    body.tools = tools.map((tool) => ({
      type: 'function',
      function: { name: tool.name, description: tool.description, parameters: tool.schema },
    }));
    body.tool_choice = 'auto';
  }
  if (engine.extraBody && typeof engine.extraBody === 'object') Object.assign(body, engine.extraBody);
  const key = apiKey(engine);
  const headers = { 'content-type': 'application/json' };
  if (key) headers.authorization = `Bearer ${key}`;

  const data = await post(url, body, headers, opts.timeoutMs ?? 300000, 0, opts.signal);
  const choice = data.choices?.[0] ?? {};
  const message = choice.message ?? {};
  const toolCalls = (message.tool_calls ?? []).map((call, i) => {
    let args = {};
    let parseError;
    try {
      args = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
    } catch (err) {
      parseError = err.message;
    }
    return {
      id: call.id ?? `call_${i}`,
      name: String(call.function?.name ?? ''),
      args: args && typeof args === 'object' ? args : {},
      parseError,
    };
  });
  return {
    text: typeof message.content === 'string' ? message.content : '',
    toolCalls,
    usage: {
      prompt: Number(data.usage?.prompt_tokens ?? 0),
      completion: Number(data.usage?.completion_tokens ?? 0),
      // OpenRouter reports hidden reasoning separately. Counting it inside
      // completion is right for the bill, but the split explains a model whose
      // output looks enormous for a five-line edit.
      reasoning: Number(data.usage?.completion_tokens_details?.reasoning_tokens ?? 0),
    },
    stopReason: choice.finish_reason ?? '',
  };
}

function anthropicMessages(messages) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      const block = { type: 'tool_result', tool_use_id: m.toolCallId, content: m.content };
      const last = out[out.length - 1];
      if (last?.role === 'user' && Array.isArray(last.content) && last.content.every((b) => b.type === 'tool_result')) {
        last.content.push(block);
      } else {
        out.push({ role: 'user', content: [block] });
      }
      continue;
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      const content = [];
      if (m.content) content.push({ type: 'text', text: m.content });
      for (const call of m.toolCalls) content.push({ type: 'tool_use', id: call.id, name: call.name, input: call.args ?? {} });
      out.push({ role: 'assistant', content });
      continue;
    }
    out.push({ role: m.role, content: [{ type: 'text', text: m.content }] });
  }
  return out;
}

async function anthropicChat(engine, messages, tools, opts) {
  const url = `${String(engine.url ?? 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`;
  const body = {
    model: engine.model,
    max_tokens: opts.maxTokens ?? engine.maxTokens ?? 4096,
    temperature: opts.temperature ?? 0,
    system: messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n'),
    messages: anthropicMessages(messages),
  };
  if (tools.length) {
    body.tools = tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.schema }));
  }
  const key = apiKey(engine);
  const headers = { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' };
  if (key) headers['x-api-key'] = key;

  const data = await post(url, body, headers, opts.timeoutMs ?? 300000, 0, opts.signal);
  const blocks = Array.isArray(data.content) ? data.content : [];
  const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const toolCalls = blocks
    .filter((b) => b.type === 'tool_use')
    .map((b) => ({ id: b.id, name: b.name, args: b.input ?? {} }));
  return {
    text,
    toolCalls,
    usage: {
      prompt: Number(data.usage?.input_tokens ?? 0),
      completion: Number(data.usage?.output_tokens ?? 0),
      reasoning: 0,
    },
    stopReason: data.stop_reason ?? '',
  };
}

/**
 * Ollama's native endpoint. Its OpenAI-compatible one ignores `num_ctx`, and a
 * local model with a 4k window would fail on schema alone — so the small-model
 * tier talks to the native API, where the context window is a parameter.
 */
async function ollamaChat(engine, messages, tools, opts) {
  const url = `${String(engine.url ?? 'http://localhost:11434').replace(/\/v1$/, '').replace(/\/$/, '')}/api/chat`;
  const converted = messages.map((m) => {
    if (m.role === 'tool') return { role: 'tool', content: m.content };
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || '',
        tool_calls: m.toolCalls.map((call) => ({ function: { name: call.name, arguments: call.args ?? {} } })),
      };
    }
    return { role: m.role, content: m.content };
  });
  const body = {
    model: engine.model,
    messages: converted,
    stream: false,
    options: { temperature: opts.temperature ?? 0, num_ctx: engine.numCtx ?? 32768 },
  };
  // qwen3 and other thinking models accept `think: false` on the native API.
  if (engine.think === false) body.think = false;
  if (tools.length) {
    body.tools = tools.map((tool) => ({
      type: 'function',
      function: { name: tool.name, description: tool.description, parameters: tool.schema },
    }));
  }
  const data = await post(url, body, { 'content-type': 'application/json' }, opts.timeoutMs ?? 600000, 0, opts.signal);
  const message = data.message ?? {};
  const toolCalls = (message.tool_calls ?? []).map((call, i) => {
    const raw = call.function?.arguments;
    let args = raw;
    let parseError;
    if (typeof raw === 'string') {
      try {
        args = JSON.parse(raw);
      } catch (err) {
        parseError = err.message;
      }
    }
    return { id: call.id ?? `ollama_${i}`, name: String(call.function?.name ?? ''), args: args && typeof args === 'object' ? args : {}, parseError };
  });
  return {
    text: typeof message.content === 'string' ? message.content : '',
    toolCalls,
    usage: { prompt: Number(data.prompt_eval_count ?? 0), completion: Number(data.eval_count ?? 0), reasoning: 0 },
    stopReason: data.done_reason ?? '',
  };
}

export async function chat(engine, messages, tools, opts = {}) {
  if (engine.kind === 'anthropic') return anthropicChat(engine, messages, tools, opts);
  if (engine.kind === 'ollama') return ollamaChat(engine, messages, tools, opts);
  return openaiChat(engine, messages, tools, opts);
}

export function requireEngine(engine) {
  if (!engine?.model) throw new Error('engine needs a model');
  if (engine.kind === 'anthropic' && !apiKey(engine)) throw new Error(`${engine.id}: set ${engine.apiKeyEnv ?? 'an api key'}`);
  if (engine.kind !== 'anthropic' && engine.apiKeyEnv && !apiKey(engine) && !/localhost|127\.0\.0\.1/.test(engine.url ?? '')) {
    throw new Error(`${engine.id}: set ${engine.apiKeyEnv}`);
  }
  return engine;
}
