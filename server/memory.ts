/**
 * Memory: what agents remember, with a three-rung access hierarchy.
 *
 *   superbot — read, write, delete
 *   subbot   — read, write
 *   nobot    — read
 *
 * Levels are per agent (`memory.level.<agent>` setting), default `subbot`.
 * Every memory is local, scoped (global / project / agent) and editable.
 */
import { randomUUID } from 'node:crypto';
import { basename, join } from 'node:path';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import type { Store } from './store';
import { rootDir } from './workspace';

export type MemoryLevel = 'superbot' | 'subbot' | 'nobot';
export type MemoryScope = 'global' | 'project' | 'agent';
export type MemoryAction = 'read' | 'write' | 'create' | 'delete';

export interface Memory {
  id: string;
  scope: MemoryScope;
  project_id: string | null;
  agent: string | null;
  kind: string;
  text: string;
  source: string;
  file: string | null;
  /** The conversation that produced this memory (Pip chat or a run thread). */
  conversation_id: string | null;
  conversation_title: string | null;
  pinned: number;
  created_at: number;
  updated_at: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  project_id TEXT,
  agent TEXT,
  kind TEXT NOT NULL DEFAULT 'note',
  text TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'agent',
  file TEXT,
  conversation_id TEXT,
  conversation_title TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS memories_scope ON memories(scope, project_id);
`;

function db(store: Store) {
  const d = store.database();
  d.exec(SCHEMA);
  const cols = d.prepare('PRAGMA table_info(memories)').all() as unknown as { name: string }[];
  if (!cols.some((c) => c.name === 'file')) d.exec('ALTER TABLE memories ADD COLUMN file TEXT');
  if (!cols.some((c) => c.name === 'conversation_id')) d.exec('ALTER TABLE memories ADD COLUMN conversation_id TEXT');
  if (!cols.some((c) => c.name === 'conversation_title')) d.exec('ALTER TABLE memories ADD COLUMN conversation_title TEXT');
  return d;
}

/** Memories are markdown files — models may only write .md here. */
function memoryDir(scope: MemoryScope, projectId: string | null, agent: string | null): string {
  const base = join(rootDir(), 'memory');
  if (scope === 'project' && projectId) return join(base, 'projects', projectId);
  if (scope === 'agent' && agent) return join(base, 'agents', agent.replace(/[^a-z0-9_-]/gi, '-'));
  return join(base, 'global');
}

/** A readable file name, always suffixed with the id so two memories can never
 *  collide on disk. Models may pick the readable half (`file: "auth-decisions"`). */
function memoryFileName(id: string, wanted: unknown): string {
  const raw = String(wanted ?? '').trim();
  const stem = raw.replace(/^.*[\\/]/, '').replace(/\.md$/i, '');
  const slug = stem
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug && slug !== id ? `${slug}-${id}.md` : `${id}.md`;
}

function writeMemoryFile(
  scope: MemoryScope,
  projectId: string | null,
  agent: string | null,
  id: string,
  text: string,
  name?: string,
): string {
  const dir = memoryDir(scope, projectId, agent);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name ?? `${id}.md`);
  writeFileSync(file, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
  return file;
}

export const LEVELS: MemoryLevel[] = ['superbot', 'subbot', 'nobot'];

export function levelOf(store: Store, agent: string): MemoryLevel {
  const key = `memory.level.${agent || 'unknown'}`;
  const value = store.getSetting(key);
  return (LEVELS as string[]).includes(value ?? '') ? (value as MemoryLevel) : 'subbot';
}

export function can(level: MemoryLevel, action: MemoryAction): boolean {
  if (level === 'superbot') return true;
  if (level === 'subbot') return action !== 'delete';
  return action === 'read';
}

export function setLevel(store: Store, agent: string, level: string): MemoryLevel {
  const clean = String(level ?? '').trim();
  if (!(LEVELS as string[]).includes(clean)) throw new Error(`level must be one of ${LEVELS.join(', ')}`);
  store.putSetting(`memory.level.${agent}`, clean);
  return clean as MemoryLevel;
}

export function levels(store: Store): { agent: string; level: MemoryLevel }[] {
  return store.agents().map((a) => ({ agent: a.name, level: levelOf(store, a.name) }));
}

export function get(store: Store, id: string): Memory | undefined {
  return db(store).prepare('SELECT * FROM memories WHERE id = ?').get(id) as unknown as Memory | undefined;
}

export function create(
  store: Store,
  agent: string,
  input: {
    text?: unknown;
    scope?: unknown;
    project_id?: unknown;
    kind?: unknown;
    file?: unknown;
    conversation_id?: unknown;
    conversation_title?: unknown;
  },
): Memory {
  const text = String(input.text ?? '').trim();
  if (!text) throw new Error('text required');
  const wanted = String(input.scope ?? '');
  const scope: MemoryScope = (['global', 'project', 'agent'] as string[]).includes(wanted)
    ? (wanted as MemoryScope)
    : input.project_id
      ? 'project'
      : 'global';
  const projectId = input.project_id ? String(input.project_id) : null;
  const id = `mem-${randomUUID().slice(0, 8)}`;
  const now = Date.now();
  const conversationId = input.conversation_id ? String(input.conversation_id) : null;
  const conversationTitle = input.conversation_title ? String(input.conversation_title) : null;
  const file = writeMemoryFile(
    scope,
    scope === 'project' ? projectId : null,
    agent || null,
    id,
    text,
    memoryFileName(id, input.file),
  );
  db(store)
    .prepare(
      'INSERT INTO memories (id, scope, project_id, agent, kind, text, source, file, conversation_id, conversation_title, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)',
    )
    .run(
      id,
      scope,
      scope === 'project' ? projectId : null,
      agent || null,
      String(input.kind ?? 'note'),
      text,
      'agent',
      file,
      conversationId,
      conversationTitle,
      now,
      now,
    );
  store.addEvent({
    kind: 'memory',
    title: `remembered “${text.replace(/\s+/g, ' ').slice(0, 60)}”`,
    detail: `${scope}${agent ? ` · ${agent}` : ''}`,
    project_id: scope === 'project' ? projectId ?? undefined : undefined,
  });
  return get(store, id)!;
}

export function update(
  store: Store,
  id: string,
  patch: { text?: unknown; kind?: unknown; pinned?: unknown; file?: unknown },
): Memory | undefined {
  const existing = get(store, id);
  if (!existing) return undefined;
  const text = patch.text === undefined ? existing.text : String(patch.text).trim();
  if (!text) throw new Error('text required');
  const kind = patch.kind === undefined ? existing.kind : String(patch.kind);
  const pinned = patch.pinned === undefined ? existing.pinned : patch.pinned ? 1 : 0;
  const name =
    patch.file === undefined
      ? existing.file
        ? basename(existing.file)
        : undefined
      : memoryFileName(id, patch.file);
  const file = writeMemoryFile(existing.scope, existing.project_id, existing.agent, id, text, name);
  if (existing.file && existing.file !== file) {
    try {
      rmSync(existing.file, { force: true });
    } catch {
      /* already gone */
    }
  }
  db(store)
    .prepare('UPDATE memories SET text = ?, kind = ?, file = ?, pinned = ?, updated_at = ? WHERE id = ?')
    .run(text, kind, file, pinned, Date.now(), id);
  store.addEvent({ kind: 'memory', title: `updated memory “${text.slice(0, 60)}”`, detail: existing.scope });
  return get(store, id);
}

export function recall(
  store: Store,
  agent: string,
  input: { query?: unknown; scope?: unknown; project_id?: unknown; limit?: unknown } = {},
): Memory[] {
  const rows = db(store).prepare('SELECT * FROM memories ORDER BY pinned DESC, updated_at DESC').all() as unknown as Memory[];
  const scope = input.scope ? String(input.scope) : '';
  const project = input.project_id ? String(input.project_id) : '';
  const query = String(input.query ?? '').toLowerCase().trim();
  const tokens = query.split(/[^a-z0-9_]+/).filter((t) => t.length > 2);

  const visible = rows.filter((m) => {
    if (scope) return m.scope === scope;
    if (m.scope === 'global') return true;
    if (m.scope === 'agent') return m.agent === agent;
    if (m.scope === 'project') return project ? m.project_id === project : true;
    return false;
  });

  const scored = visible.map((m) => {
    let score = m.pinned ? 2 : 0;
    if (tokens.length) {
      const lower = m.text.toLowerCase();
      let hits = 0;
      for (const token of tokens) if (lower.includes(token)) hits++;
      score += (hits / tokens.length) * 3;
    }
    return { m, score };
  });

  const limit = Math.max(1, Math.min(100, Number(input.limit ?? 20) || 20));
  return scored
    .filter((x) => (tokens.length ? x.score > 0 : true))
    .sort((a, b) => b.score - a.score || b.m.updated_at - a.m.updated_at)
    .slice(0, limit)
    .map((x) => x.m);
}

/** Flat list for the UI (no agent-visibility filtering). */
export function list(
  store: Store,
  input: { query?: unknown; scope?: unknown; project_id?: unknown; limit?: unknown } = {},
): Memory[] {
  return recall(store, '__ui__', { ...input, scope: input.scope || undefined });
}

export function forget(store: Store, id: string): boolean {
  const existing = get(store, id);
  if (existing?.file) {
    try {
      rmSync(existing.file, { force: true });
    } catch {
      /* already gone */
    }
  }
  const result = db(store).prepare('DELETE FROM memories WHERE id = ?').run(String(id ?? ''));
  return Number(result.changes ?? 0) > 0;
}
