import type { Store } from './store';

/**
 * Tachyon wire — the compact cross-agent signal. One op character, the task id,
 * and an optional positional argument. The sender/recipient are implicit (the
 * MCP session), and all the bulk lives in the ledger — so a signal is ~2–4
 * tokens. Example: "D t42" = done.
 */
export const OPS: Record<string, string> = {
  C: 'claim',
  D: 'done',
  S: 'state',
  H: 'handoff',
  F: 'flag',
  Q: 'ask',
  A: 'answer',
  K: 'ack',
  N: 'nack',
  B: 'batch',
};

const CODES_KEY = 'agent_codes';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function codes(store: Store): Record<string, string> {
  try {
    return JSON.parse(store.getSetting(CODES_KEY) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

/** Assign (once) a one-character code to an agent, so signals can say "b". */
export function agentCode(store: Store, name: string): string {
  const map = codes(store);
  if (map[name]) return map[name];
  const used = new Set(Object.values(map));
  const next = [...ALPHABET].find((c) => !used.has(c)) ?? '?';
  map[name] = next;
  store.putSetting(CODES_KEY, JSON.stringify(map));
  return next;
}

export function agentForCode(store: Store, code: string): string | undefined {
  const map = codes(store);
  return Object.keys(map).find((k) => map[k] === code);
}

/** The codebook: agent name → one-char code. */
export function roster(store: Store): Record<string, string> {
  return codes(store);
}

export interface Wire {
  op: string;
  task: string;
  arg?: string;
}

/** Parse "D t42" / "H t42 b" / "A t42 need tests" → { op, task, arg }. */
export function parseWire(s: string): Wire | undefined {
  const parts = s.trim().split(/\s+/);
  if (!parts.length || !parts[0]) return undefined;
  const op = parts[0].toUpperCase();
  if (!OPS[op]) return undefined;
  return { op, task: parts[1] ?? '', arg: parts.length > 2 ? parts.slice(2).join(' ') : undefined };
}

export function formatWire(op: string, task: string, arg?: string): string {
  return [op.toUpperCase(), task, arg].filter((x) => x !== undefined && x !== '').join(' ');
}
