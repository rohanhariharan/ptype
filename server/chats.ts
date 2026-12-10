import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { projectDir } from './workspace';
import type { ChatMessageRecord, ChatRecord, Project } from '../os';
import type { Store } from './store';
import { generateChatTitle } from './llm';

/** One step the turn took: a tool, what it did, what came back. */
export interface ChatWorkStep {
  tool?: string;
  label?: string;
  result?: string;
  /** What render drew, kept so the drawing survives a reload. */
  elements?: unknown;
}

export interface ChatTurn {
  projectId: string;
  chatId: string;
  title?: string;
  user: string;
  assistant: string;
  userTs?: number;
  /** What the assistant did between the question and the answer. */
  work?: ChatWorkStep[];
}

function slug(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'chat'
  );
}

function titleFrom(text: string): string {
  const first = text
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (!first) return 'Chat';
  return first.replace(/^#+\s*/, '').replace(/[*_`>]/g, '').slice(0, 72).trim() || 'Chat';
}

/** Keep chat logs inside the project but out of the repository's commits. */
function ensureChatsDir(root: string): string {
  const dir = join(root, 'chats');
  mkdirSync(dir, { recursive: true });
  try {
    const rel = execFileSync('git', ['-C', root, 'rev-parse', '--git-path', 'info/exclude'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 10_000,
    }).trim();
    if (rel) {
      const file = resolve(root, rel);
      const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
      if (!current.split(/\r?\n/).some((line) => line.trim() === 'chats/' || line.trim() === 'chats')) {
        appendFileSync(file, '\nchats/\n', 'utf8');
      }
    }
  } catch {
    /* not a git repository, or git is unavailable */
  }
  return dir;
}

/** The stored work list, as readable lines. A malformed row is skipped rather
 *  than breaking the whole log file. */
function parseWork(text: string): string[] {
  try {
    const steps = JSON.parse(text) as ChatWorkStep[];
    if (!Array.isArray(steps)) return [];
    return steps
      .map((step) => {
        const label = String(step?.label ?? step?.tool ?? '').replace(/\s+/g, ' ').trim();
        const result = String(step?.result ?? '').split('\n')[0]?.trim() ?? '';
        if (!label) return '';
        return result && !label.includes(result) ? `${label} — ${result}` : label;
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function render(project: Project, chat: ChatRecord, messages: ChatMessageRecord[]): string {
  const lines = [
    `# ${chat.title}`,
    '',
    `Project: ${project.title}`,
    `Updated: ${new Date().toISOString()}`,
    '',
    '---',
    '',
  ];
  for (const message of messages) {
    const at = new Date(message.ts).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    if (message.role === 'work') {
      const steps = parseWork(message.text);
      if (!steps.length) continue;
      lines.push('### Worked', '', ...steps.map((step) => `- ${step}`), '');
      continue;
    }
    const who = message.role === 'user' ? 'You' : 'proto Engine';
    lines.push(`## ${who} · ${at}`, '', message.text.trim(), '');
  }
  return `${lines.join('\n')}\n`;
}

/** Append one turn to a project's chat log and rewrite its markdown file. */
export async function saveChatTurn(store: Store, project: Project, turn: ChatTurn): Promise<{ chat: ChatRecord; path: string }> {
  let id = turn.chatId || `conv-${Date.now().toString(36)}`;
  const existing = store.chat(id);
  // A chat belongs to exactly one project. If an id arrives from another
  // project, give it a fresh suffix rather than mixing the logs.
  if (existing && existing.project_id !== project.id) id = `${id}-${Date.now().toString(36)}`;

  let title = existing?.title;
  if (!title) {
    title = (await generateChatTitle(turn.user, turn.assistant)) || titleFrom(turn.user) || turn.title || 'Chat';
  }
  const chat = store.ensureChat(project.id, id, title);
  if (turn.user.trim()) store.addChatMessage(chat.id, 'user', turn.user.trim(), turn.userTs ?? Date.now());
  if (turn.work?.length) store.addChatMessage(chat.id, 'work', JSON.stringify(turn.work));
  if (turn.assistant.trim()) store.addChatMessage(chat.id, 'assistant', turn.assistant.trim());

  const root = projectDir(project);
  const dir = ensureChatsDir(root);
  const safeId = chat.id.replace(/[^a-z0-9_-]+/gi, '-');
  const path = join(dir, `${slug(chat.title)}-${safeId}.md`);
  writeFileSync(path, render(project, chat, store.chatMessages(chat.id)), 'utf8');
  store.setChatPath(chat.id, path);
  return { chat: { ...chat, path }, path };
}

/** Rename a chat, move its log file to match, and keep the transcript. */
export function renameChatLog(
  store: Store,
  project: Project,
  chat: ChatRecord,
  title: string,
): { chat: ChatRecord; path: string } {
  const clean = title.replace(/\s+/g, ' ').trim().slice(0, 80) || chat.title;
  store.renameChat(chat.id, clean);
  const updated = store.chat(chat.id)!;
  const dir = ensureChatsDir(projectDir(project));
  const safeId = chat.id.replace(/[^a-z0-9_-]+/gi, '-');
  const next = join(dir, `${slug(clean)}-${safeId}.md`);
  let path = updated.path;
  try {
    if (updated.path && existsSync(updated.path) && updated.path !== next) renameSync(updated.path, next);
    path = next;
    writeFileSync(path, render(project, { ...updated, title: clean }, store.chatMessages(chat.id)), 'utf8');
    store.setChatPath(chat.id, path);
  } catch {
    if (updated.path) {
      path = updated.path;
      try {
        writeFileSync(path, render(project, { ...updated, title: clean }, store.chatMessages(chat.id)), 'utf8');
      } catch {
        /* keep the database title even if the file cannot be rewritten */
      }
    }
  }
  return { chat: { ...updated, title: clean, path }, path };
}

/** Remove a chat's database rows and its markdown mirror. */
export function deleteChatLog(store: Store, chat: ChatRecord): boolean {
  if (chat.path) {
    try {
      unlinkSync(chat.path);
    } catch {
      /* the file is a mirror; a missing one does not block the delete */
    }
  }
  return store.deleteChat(chat.id);
}
