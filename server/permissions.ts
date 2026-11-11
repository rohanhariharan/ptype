import { randomUUID } from 'node:crypto';
import type { Store } from './store';

/** A tool call waiting on a person's yes, no, or "never ask again". The turn
 *  stays open while the model waits, exactly like a question does. */
export type Decision = 'allow' | 'always' | 'deny';

export interface PermissionAsk {
  tool: string;
  /** The line above the body: what this tool is about to do. */
  title: string;
  /** The body: the command, the path, the payload, already formatted. */
  detail: string;
  /** One line beside the title — where it runs, how big it is. */
  hint?: string;
  /** The project the call belongs to, so "always" can be scoped to it. */
  project?: string;
}

interface Pending {
  resolve: (decision: Decision) => void;
}

const pending = new Map<string, Pending>();

export function openPermission(signal?: AbortSignal): { id: string; decision: Promise<Decision> } {
  const id = randomUUID();
  const decision = new Promise<Decision>((resolve, reject) => {
    const onAbort = () => {
      pending.delete(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    pending.set(id, {
      resolve: (value) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(value);
      },
    });
  });
  return { id, decision };
}

/** Resolve a waiting call. Returns false if the turn was stopped or answered. */
export function answerPermission(id: string, decision: Decision): boolean {
  const waiting = pending.get(id);
  if (!waiting) return false;
  pending.delete(id);
  waiting.resolve(decision);
  return true;
}

/* ---- remembered answers ------------------------------------------------- */

const KEY = 'permissions.always';

export interface Rule {
  tool: string;
  /** Empty string means every project on this machine. */
  project: string;
}

function read(store: Store): Rule[] {
  try {
    const raw = store.getSetting(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((rule): rule is Rule => !!rule && typeof (rule as Rule).tool === 'string')
      .map((rule) => ({ tool: String(rule.tool), project: String(rule.project ?? '') }));
  } catch {
    return [];
  }
}

/** True when this tool was already allowed for this project (or everywhere). */
export function allowed(store: Store, tool: string, project?: string): boolean {
  return read(store).some((rule) => rule.tool === tool && (!rule.project || rule.project === project));
}

export function remember(store: Store, tool: string, project?: string): Rule[] {
  const next = read(store);
  const key = { tool, project: project ?? '' };
  if (!next.some((rule) => rule.tool === key.tool && rule.project === key.project)) next.push(key);
  store.putSetting(KEY, JSON.stringify(next));
  return next;
}

export function rules(store: Store): Rule[] {
  return read(store);
}

export function clear(store: Store): void {
  store.delSetting(KEY);
}
