/**
 * Per-chat todos. A chat has its own short list — what this conversation is
 * doing — separate from the durable Todo tab. The agent writes it through the
 * typecode-todo CLI; the island beside the prompt bar reads the same file.
 *
 * Storage is one TSV per chat so a shell script can append and flip a line
 * without a JSON parser on either side: `done<TAB>name<TAB>description`.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface ChatTodo {
  name: string;
  description: string;
  done: boolean;
}

export function todosDir(): string {
  return process.env.TYPECODE_TODOS_DIR?.trim() || join(homedir(), '.config', 'ptype', 'chat-todos');
}

function safe(id: string): string {
  return (id || 'default').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

export function chatTodoPath(chat: string): string {
  return join(todosDir(), `${safe(chat)}.tsv`);
}

const clean = (value: string) => String(value ?? '').replace(/[\t\r\n]+/g, ' ').trim();

export function readChatTodos(chat: string): ChatTodo[] {
  const path = chatTodoPath(chat);
  if (!existsSync(path)) return [];
  try {
    const text = readFileSync(path, 'utf8');
    const out: ChatTodo[] = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      const [status, name, ...rest] = line.split('\t');
      const label = (name ?? '').trim();
      if (!label) continue;
      out.push({ name: label, description: (rest.join(' ') ?? '').trim(), done: status === '1' });
    }
    return out;
  } catch {
    return [];
  }
}

function write(chat: string, items: ChatTodo[]): ChatTodo[] {
  const dir = todosDir();
  const path = chatTodoPath(chat);
  try {
    mkdirSync(dir, { recursive: true });
    const body = items.map((t) => `${t.done ? 1 : 0}\t${clean(t.name)}\t${clean(t.description)}`).join('\n');
    writeFileSync(path, body ? `${body}\n` : '', 'utf8');
  } catch {
    /* a chat list that cannot be written must not break the turn */
  }
  return items;
}

export function createChatTodo(chat: string, name: string, description: string, done: boolean): ChatTodo[] {
  const label = clean(name);
  const items = readChatTodos(chat);
  if (!label) return items;
  const existing = items.find((t) => t.name.toLowerCase() === label.toLowerCase());
  if (existing) {
    existing.description = clean(description) || existing.description;
    if (done) existing.done = true;
    return write(chat, items);
  }
  return write(chat, [...items, { name: label, description: clean(description), done }]);
}

/** Flip one todo by name. Returns the list, and whether anything matched. */
export function flipChatTodo(chat: string, name: string): { items: ChatTodo[]; found: boolean } {
  const label = clean(name).toLowerCase();
  const items = readChatTodos(chat);
  let found = false;
  for (const item of items) {
    if (item.name.toLowerCase() === label) {
      item.done = !item.done;
      found = true;
      break;
    }
  }
  return { items: found ? write(chat, items) : items, found };
}

export function deleteChatTodo(chat: string, name: string): { items: ChatTodo[]; found: boolean } {
  const label = clean(name).toLowerCase();
  const items = readChatTodos(chat);
  const next = items.filter((t) => t.name.toLowerCase() !== label);
  const found = next.length !== items.length;
  return { items: found ? write(chat, next) : items, found };
}

/** Drop lists that have not been touched in a month, on boot. */
export function pruneChatTodos(): void {
  const dir = todosDir();
  try {
    if (!existsSync(dir)) return;
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      try {
        if (statSync(file).mtimeMs < cutoff) unlinkSync(file);
      } catch {
        /* leave it */
      }
    }
  } catch {
    /* no directory yet */
  }
}
