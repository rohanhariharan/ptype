/**
 * A todo list, and nothing more: text, done, when. It persists because it is
 * the one thing worth carrying between sessions — what is left to do.
 */
import type { Store } from './store';

export interface Todo {
  id: string;
  text: string;
  done: boolean;
  created: number;
  doneAt?: number;
}

const KEY = 'todo_list';
const MAX = 500;

function read(store: Store): Todo[] {
  try {
    const raw = store.getSetting(KEY);
    const list = raw ? (JSON.parse(raw) as Todo[]) : [];
    return Array.isArray(list) ? list.filter((t) => t && typeof t.text === 'string') : [];
  } catch {
    return [];
  }
}

function write(store: Store, list: Todo[]): Todo[] {
  store.putSetting(KEY, JSON.stringify(list.slice(0, MAX)));
  return list;
}

export function listTodos(store: Store): Todo[] {
  return read(store);
}

export function addTodo(store: Store, text: string): Todo | null {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  if (!clean) return null;
  const todo: Todo = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    text: clean,
    done: false,
    created: Date.now(),
  };
  write(store, [todo, ...read(store)]);
  return todo;
}

export function updateTodo(store: Store, id: string, patch: { text?: string; done?: boolean }): Todo | null {
  const list = read(store);
  const at = list.findIndex((t) => t.id === id);
  if (at < 0) return null;
  const next: Todo = { ...list[at] };
  if (typeof patch.text === 'string') {
    const clean = patch.text.replace(/\s+/g, ' ').trim().slice(0, 500);
    if (clean) next.text = clean;
  }
  if (typeof patch.done === 'boolean' && patch.done !== next.done) {
    next.done = patch.done;
    if (patch.done) next.doneAt = Date.now();
    else delete next.doneAt;
  }
  list[at] = next;
  write(store, list);
  return next;
}

export function removeTodo(store: Store, id: string): boolean {
  const list = read(store);
  const next = list.filter((t) => t.id !== id);
  if (next.length === list.length) return false;
  write(store, next);
  return true;
}

/** Drop everything that is done. Returns how many went. */
export function clearDone(store: Store): number {
  const list = read(store);
  const next = list.filter((t) => !t.done);
  write(store, next);
  return list.length - next.length;
}
