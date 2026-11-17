/**
 * execute: a small JavaScript runtime for the agent. It gets JSON, strings,
 * fetch and the standard built-ins — no filesystem, no process, no imports.
 * For anything else there is the shell.
 */
import vm from 'node:vm';

export interface JsReply {
  ok: boolean;
  output: string;
}

const LIMIT = 20_000;

function printable(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined) return 'undefined';
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

export async function runJs(code: string, timeoutMs = 20_000): Promise<JsReply> {
  const source = String(code ?? '').trim();
  if (!source) return { ok: false, output: 'no code to run' };
  const lines: string[] = [];
  const push = (...args: unknown[]) => {
    if (lines.length < 500) lines.push(args.map(printable).join(' '));
  };
  const sandbox = {
    console: { log: push, info: push, warn: push, error: push },
    fetch: (input: string, init?: RequestInit) =>
      fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(Math.min(timeoutMs, 15_000)) }),
    JSON,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    Promise,
    RegExp,
    Error,
    Intl,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    structuredClone,
  };
  try {
    const script = new vm.Script(`(async () => {\n${source}\n})()`);
    const returned: unknown = await script.runInNewContext(sandbox, {
      timeout: timeoutMs,
      displayErrors: true,
    });
    const printed = lines.join('\n');
    const tail = returned === undefined ? '' : printable(returned);
    const output = [printed, tail].filter(Boolean).join('\n') || '(no output)';
    return { ok: true, output: output.length > LIMIT ? `${output.slice(0, LIMIT)}\n… (truncated)` : output };
  } catch (err) {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, output: [lines.join('\n'), message].filter(Boolean).join('\n') };
  }
}
