import { DatabaseSync } from 'node:sqlite';
import { notify } from './bus';
import { announce, announceMessage, taskState } from './ledger';
import { SAMPLE_PROJECTS } from './data';
import { DEFAULT_PRESETS, DEFAULT_PROMPT_ROOT, renderPrompt, slug } from './prompts';
import { projectDir } from './workspace';
import type { CatalogPlugin, Plugin } from './plugins';
import type { ActionKind, AgentAction, ChangeRecord, ChatMessageRecord, ChatRecord, ConnectorEvent, ConnectorKind, ConnectorRecord, EmailConnectorConfig, Job, JobMessage, JobPreset, JobStatus, Project, Seed, SeedKind, SurfaceRequest, Thread, ThreadMessage } from '../os';

export interface SeedInput {
  kind?: SeedKind;
  content?: string;
  project_id?: string;
  intent?: string;
  tags?: string[];
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, key TEXT NOT NULL, title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', code TEXT NOT NULL DEFAULT '',
  due INTEGER NOT NULL, target_finish INTEGER NOT NULL, buffer_hours INTEGER NOT NULL,
  seed_ids TEXT NOT NULL DEFAULT '[]',
  git TEXT NOT NULL DEFAULT '',
  root TEXT NOT NULL DEFAULT '', repo TEXT NOT NULL DEFAULT '',
  branch TEXT NOT NULL DEFAULT '', commands TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS todos (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, ord INTEGER NOT NULL,
  title TEXT NOT NULL, detail TEXT, estimate INTEGER, slot INTEGER,
  state TEXT NOT NULL, tested_by TEXT,
  result_path TEXT NOT NULL DEFAULT '',
  depends_on TEXT NOT NULL DEFAULT '[]', owner TEXT, claimed_at INTEGER
);
CREATE TABLE IF NOT EXISTS seeds (
  id TEXT PRIMARY KEY, key TEXT NOT NULL, kind TEXT NOT NULL, content TEXT NOT NULL,
  created_at INTEGER NOT NULL, project_id TEXT, intent TEXT, tags TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY, todo_id TEXT NOT NULL, title TEXT NOT NULL,
  context_used INTEGER NOT NULL, context_limit INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS actions (
  id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, todo_id TEXT NOT NULL,
  kind TEXT NOT NULL, label TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
  detail TEXT, project_id TEXT, todo_id TEXT
);
CREATE TABLE IF NOT EXISTS job_presets (
  id TEXT PRIMARY KEY, key TEXT NOT NULL, label TEXT NOT NULL, prompt TEXT NOT NULL,
  created_at INTEGER NOT NULL, ord INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS diffs (
  id TEXT PRIMARY KEY, todo_id TEXT NOT NULL, path TEXT NOT NULL,
  before TEXT NOT NULL, after TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS changes (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, todo_id TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL,
  before_exists INTEGER NOT NULL DEFAULT 1, truncated INTEGER NOT NULL DEFAULT 0,
  ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL,
  role TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chats_project ON chats(project_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages ON chat_messages(chat_id, id);
CREATE TABLE IF NOT EXISTS connectors (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1, events TEXT NOT NULL DEFAULT '["run_done","run_error"]',
  config TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_changes_project ON changes(project_id, ts DESC);
CREATE TABLE IF NOT EXISTS plugins (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, mark TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general', description TEXT NOT NULL DEFAULT '',
  preset TEXT NOT NULL DEFAULT '', guidance TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'catalog', enabled INTEGER NOT NULL DEFAULT 0,
  installed_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, prompt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS job_messages (
  id TEXT PRIMARY KEY, job_id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL,
  tool TEXT, path TEXT, before TEXT, after TEXT, ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS agents (
  name TEXT PRIMARY KEY, machine TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'mcp',
  calls INTEGER NOT NULL DEFAULT 0, last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS handoffs (
  from_provider TEXT NOT NULL, to_provider TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0, last_ts INTEGER NOT NULL,
  PRIMARY KEY (from_provider, to_provider)
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  from_agent TEXT NOT NULL,
  to_agent TEXT,
  task_id TEXT,
  text TEXT NOT NULL,
  read_at INTEGER
);
`;

/** Hard ceiling for the table; the plan limit is enforced in the HTTP layer. */
export interface TimelineEvent {
  id: number;
  ts: number;
  kind: string;
  title: string;
  detail?: string;
  project_id?: string;
  todo_id?: string;
}

export interface ConnectedAgent {
  name: string;
  machine: string;
  kind: string;
  calls: number;
  last_seen: number;
}

export interface Handoff {
  from_provider: string;
  to_provider: string;
  count: number;
  last_ts: number;
}

export interface AgentMessage {
  id: number;
  ts: number;
  from_agent: string;
  to_agent: string | null;
  task_id: string | null;
  text: string;
  read_at: number | null;
}

interface ProjectRow {
  id: string;
  title: string;
  description: string;
  code: string;
  due: number;
  target_finish: number;
  buffer_hours: number;
  seed_ids: string;
  git: string;
  root: string;
  repo: string;
  branch: string;
  commands: string;
}
interface TodoRow {
  id: string;
  project_id: string;
  title: string;
  detail: string | null;
  estimate: number | null;
  slot: number | null;
  state: string;
  tested_by: string | null;
  result_path: string;
  depends_on: string;
  owner: string | null;
  claimed_at: number | null;
}
interface ThreadRow {
  id: string;
  todo_id: string;
  title: string;
  context_used: number;
  context_limit: number;
}
interface PresetRow {
  id: string;
  key: string;
  label: string;
  prompt: string;
  ord: number;
}
interface DiffRow {
  id: string;
  todo_id: string;
  path: string;
  before: string;
  after: string;
  ts: number;
}

/** One file write an agent made, kept so the console can replay it later. */
export interface DiffRecord {
  id: string;
  path: string;
  before: string;
  after: string;
  ts: number;
}

interface PluginRow {
  id: string;
  name: string;
  mark: string;
  version: string;
  author: string;
  category: string;
  description: string;
  preset: string;
  guidance: string;
  source: string;
  enabled: number;
  installed_at: number;
}

function parseCommands(raw: string): Project['commands'] {
  try {
    const parsed = JSON.parse(raw || '{}') as Project['commands'];
    return parsed && typeof parsed === 'object' && Object.keys(parsed).length ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * SQLite-backed store. The ledger is the single source of truth now: projects,
 * todos, seeds, threads, messages and the agent's real actions all live here.
 */
export class Store {
  constructor(private db: DatabaseSync) {
    this.db.exec(SCHEMA);
    this.migrate();
    this.seedIfEmpty();
    this.seedPresets();
    this.backfillResultPaths();
  }

  /** The raw handle, for feature modules (RAG) that own their own tables. */
  database(): DatabaseSync {
    return this.db;
  }

  /** Every request needs a destination. Older rows and sample rows get their
   *  project's real workspace folder until someone gives them a tighter path. */
  private backfillResultPaths() {
    for (const project of this.projects()) {
      if (project.todos.every((todo) => todo.result_path)) continue;
      const fallback = projectDir(project);
      this.db
        .prepare("UPDATE todos SET result_path = ? WHERE project_id = ? AND (result_path IS NULL OR result_path = '')")
        .run(fallback, project.id);
    }
  }

  /** First run: lay down the stock job presets and the prompt root. */
  private seedPresets() {
    const n = (this.db.prepare('SELECT COUNT(*) AS n FROM job_presets').get() as { n: number }).n;
    if (n === 0) {
      DEFAULT_PRESETS.forEach((p, i) => {
        this.db
          .prepare('INSERT INTO job_presets (id, key, label, prompt, created_at, ord) VALUES (?, ?, ?, ?, ?, ?)')
          .run(`preset-${slug(p.label)}`, slug(p.label), p.label, p.prompt, Date.now(), i);
      });
    }
    if (this.setting('prompt_root') === undefined) this.setSetting('prompt_root', DEFAULT_PROMPT_ROOT);
  }

  /** Bring an older ledger up to date: projects gained description and code. */
  private migrate() {
    const cols = this.db.prepare('PRAGMA table_info(projects)').all() as unknown as Array<{ name: string }>;
    const names = new Set(cols.map((c) => c.name));
    if (!names.has('description')) this.db.exec("ALTER TABLE projects ADD COLUMN description TEXT NOT NULL DEFAULT ''");
    if (!names.has('code')) this.db.exec("ALTER TABLE projects ADD COLUMN code TEXT NOT NULL DEFAULT ''");
    if (!names.has('root')) this.db.exec("ALTER TABLE projects ADD COLUMN root TEXT NOT NULL DEFAULT ''");
    if (!names.has('repo')) this.db.exec("ALTER TABLE projects ADD COLUMN repo TEXT NOT NULL DEFAULT ''");
    if (!names.has('branch')) this.db.exec("ALTER TABLE projects ADD COLUMN branch TEXT NOT NULL DEFAULT ''");
    if (!names.has('commands')) this.db.exec("ALTER TABLE projects ADD COLUMN commands TEXT NOT NULL DEFAULT '{}'");
    // connectors gained an email config block
    try {
      const ccols = this.db.prepare('PRAGMA table_info(connectors)').all() as unknown as Array<{ name: string }>;
      const cnames = new Set(ccols.map((c) => c.name));
      if (ccols.length && !cnames.has('config')) this.db.exec("ALTER TABLE connectors ADD COLUMN config TEXT NOT NULL DEFAULT '{}'");
    } catch {
      /* table may not exist yet */
    }
    // actions gained the trajectory fields (tool / args / result / ms)
    const acols = this.db.prepare('PRAGMA table_info(actions)').all() as unknown as Array<{ name: string }>;
    const anames = new Set(acols.map((c) => c.name));
    if (!anames.has('tool')) this.db.exec('ALTER TABLE actions ADD COLUMN tool TEXT');
    if (!anames.has('args')) this.db.exec('ALTER TABLE actions ADD COLUMN args TEXT');
    if (!anames.has('result')) this.db.exec('ALTER TABLE actions ADD COLUMN result TEXT');
    if (!anames.has('ms')) this.db.exec('ALTER TABLE actions ADD COLUMN ms INTEGER');
    // todos gained Interlink fields: dependencies, the claiming agent, when claimed
    const tcols = this.db.prepare('PRAGMA table_info(todos)').all() as unknown as Array<{ name: string }>;
    const tnames = new Set(tcols.map((c) => c.name));
    if (!tnames.has('depends_on')) this.db.exec("ALTER TABLE todos ADD COLUMN depends_on TEXT NOT NULL DEFAULT '[]'");
    if (!tnames.has('owner')) this.db.exec('ALTER TABLE todos ADD COLUMN owner TEXT');
    if (!tnames.has('claimed_at')) this.db.exec('ALTER TABLE todos ADD COLUMN claimed_at INTEGER');
    if (!tnames.has('result_path')) this.db.exec("ALTER TABLE todos ADD COLUMN result_path TEXT NOT NULL DEFAULT ''");
  }

  private seedIfEmpty() {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM projects').get() as { n: number };
    if (row.n > 0) return;
    this.seed();
  }

  seed() {
    this.clear();
    const now = Date.now();
    const insertProject = this.db.prepare(
      'INSERT INTO projects (id, key, title, description, code, due, target_finish, buffer_hours, seed_ids) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insertTodo = this.db.prepare(
      'INSERT INTO todos (id, project_id, ord, title, detail, estimate, slot, state, tested_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insertThread = this.db.prepare(
      'INSERT INTO threads (id, todo_id, title, context_used, context_limit) VALUES (?, ?, ?, ?, ?)',
    );
    const insertMessage = this.db.prepare('INSERT INTO messages (id, thread_id, role, text, ts) VALUES (?, ?, ?, ?, ?)');
    const insertAction = this.db.prepare(
      'INSERT INTO actions (id, thread_id, todo_id, kind, label, ts) VALUES (?, ?, ?, ?, ?, ?)',
    );

    for (const p of SAMPLE_PROJECTS) {
      insertProject.run(p.id, 'dev-demo', p.title, p.description ?? '', p.code ?? '', p.due, p.target_finish, p.buffer_hours, JSON.stringify(p.seed_ids));
      this.addEvent({ kind: 'project', title: `created “${p.title}”`, project_id: p.id });
      p.todos.forEach((todo, i) => {
        insertTodo.run(todo.id, p.id, i, todo.title, todo.detail ?? null, todo.estimate ?? null, todo.slot ?? null, todo.state, todo.tested_by ?? null);
        const threadId = `thread-${todo.id}`;
        insertThread.run(
          threadId,
          todo.id,
          todo.title,
          Math.floor(todo.estimate ? todo.estimate * 900 : 2400),
          8000,
        );
        insertMessage.run(`${todo.id}-m1`, threadId, 'user', `Let's handle “${todo.title}”.`, now - 5_400_000);
        insertMessage.run(`${todo.id}-m2`, threadId, 'agent', seedAgentLine(todo.title, todo.state), now - 5_100_000);
        // Historical actions for work already done, so the grid isn't empty.
        if (todo.state === 'done') {
          insertAction.run(`${todo.id}-a0`, threadId, todo.id, 'write', `wrote code for “${todo.title.toLowerCase()}”`, now - 7_200_000);
          insertAction.run(`${todo.id}-a1`, threadId, todo.id, 'test', `tested “${todo.title.toLowerCase()}”`, now - 7_100_000);
        }
      });
    }
  }

  private clear() {
    for (const t of ['actions', 'messages', 'threads', 'seeds', 'todos', 'projects', 'events', 'diffs']) {
      this.db.exec(`DELETE FROM ${t}`);
    }
  }

  reset() {
    this.seed();
  }

  /** Remove every project, task, thread, seed and event. */
  clearAll() {
    this.clear();
    this.addEvent({ kind: 'system', title: 'cleared all projects and tasks' });
  }

  /**
   * Create a project. The title is generated from the user's description; the
   * id is a short 5-char alphanumeric code so it is easy to store and refer to.
   */
  createProject(title: string, description = '', dueHours = 48, bufferHours = 10, key = 'dev-demo'): Project {
    const seed = `${description}\n${title}\n${Date.now()}`;
    let code = shortCode(seed);
    let n = 2;
    while (this.db.prepare('SELECT 1 FROM projects WHERE id = ? OR code = ?').get(`proj-${code}`, code)) code = shortCode(`${seed}\n${n++}`);
    const id = `proj-${code}`;
    const due = Date.now() + dueHours * 3_600_000;
    const buffer = bufferHours;
    const target = due - buffer * 3_600_000;
    this.db
      .prepare('INSERT INTO projects (id, key, title, description, code, due, target_finish, buffer_hours, seed_ids, git) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, key, title, description, code, due, target, buffer, '[]', '');
    this.addEvent({ kind: 'project', title: `created “${title}”`, detail: description || undefined, project_id: id });
    return { id, title, description, code, due, target_finish: target, buffer_hours: buffer, seed_ids: [], todos: [] };
  }

  projects(): Project[] {
    const rows = this.db.prepare('SELECT * FROM projects ORDER BY rowid').all() as unknown as ProjectRow[];
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description || undefined,
      code: r.code || undefined,
      due: r.due,
      target_finish: r.target_finish,
      buffer_hours: r.buffer_hours,
      seed_ids: JSON.parse(r.seed_ids) as string[],
      git: r.git || undefined,
      root: r.root || undefined,
      repo: r.repo || undefined,
      branch: r.branch || undefined,
      commands: parseCommands(r.commands),
      todos: (this.db.prepare('SELECT * FROM todos WHERE project_id = ? ORDER BY ord').all(r.id) as unknown as TodoRow[]).map(
        (t) => ({
          id: t.id,
          title: t.title,
          detail: t.detail ?? undefined,
          project_id: t.project_id ?? undefined,
          estimate: t.estimate ?? undefined,
          slot: t.slot ?? undefined,
          state: t.state as Project['todos'][number]['state'],
          tested_by: t.tested_by ?? undefined,
          result_path: t.result_path || undefined,
          depends_on: JSON.parse(t.depends_on || '[]') as string[],
          owner: t.owner ?? undefined,
          claimed_at: t.claimed_at ?? undefined,
        }),
      ),
    }));
  }

  project(id: string): Project | undefined {
    return this.projects().find((p) => p.id === id);
  }

  handoffs(): Handoff[] {
    return this.db.prepare('SELECT * FROM handoffs ORDER BY count DESC').all() as unknown as Handoff[];
  }

  // ---- Interlink: agent-to-agent messages (the inbox over the ledger) ----

  sendMessage(from: string, to: string | null | undefined, text: string, taskId?: string): AgentMessage {
    const to_agent = to && to.trim() ? to.trim() : null;
    const body = text.trim();
    const info = this.db
      .prepare('INSERT INTO notes (ts, from_agent, to_agent, task_id, text) VALUES (?, ?, ?, ?, ?)')
      .run(Date.now(), from, to_agent, taskId ?? null, body);
    const id = Number(info.lastInsertRowid);
    this.addEvent({
      kind: 'message',
      title: to_agent ? `@${to_agent} ← @${from}: ${body}` : `broadcast ← @${from}: ${body}`,
      detail: taskId ?? undefined,
    });
    announceMessage({ id, from, to: to_agent });
    return this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as unknown as AgentMessage;
  }

  messagesFor(agent: string, sinceId = 0, unreadOnly = false): AgentMessage[] {
    const rows = this.db
      .prepare('SELECT * FROM notes WHERE id > ? AND (to_agent = ? OR to_agent IS NULL) ORDER BY id')
      .all(sinceId, agent) as unknown as AgentMessage[];
    return unreadOnly ? rows.filter((m) => m.to_agent === null || m.read_at === null) : rows;
  }

  markMessagesRead(agent: string, ids: number[]): void {
    if (!ids.length) return;
    const stmt = this.db.prepare('UPDATE notes SET read_at = ? WHERE id = ? AND to_agent = ?');
    for (const id of ids) stmt.run(Date.now(), id, agent);
    notify();
  }

  unreadMessages(agent: string): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM notes WHERE to_agent = ? AND read_at IS NULL').get(agent) as { n: number }).n;
  }

  /** Recent directed-message edges (from → to), for the mesh arrows. */
  messageEdges(limit = 40, sinceMs = 0): Array<{ from: string; to: string; count: number; last_ts: number }> {
    const rows = this.db
      .prepare(
        'SELECT from_agent, to_agent, COUNT(*) AS count, MAX(ts) AS last_ts FROM notes WHERE to_agent IS NOT NULL AND ts > ? GROUP BY from_agent, to_agent ORDER BY last_ts DESC LIMIT ?',
      )
      .all(sinceMs, limit) as unknown as Array<{ from_agent: string; to_agent: string; count: number; last_ts: number }>;
    return rows.map((r) => ({ from: r.from_agent, to: r.to_agent, count: r.count, last_ts: r.last_ts }));
  }

  // ---- job presets (editable prompts appended into the root) ----

  private setting(key: string): string | undefined {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value;
  }

  private setSetting(key: string, value: string): void {
    this.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);
  }

  /** Public access to the settings table (auth tokens, client ids, …). */
  getSetting(key: string): string | undefined {
    return this.setting(key);
  }

  putSetting(key: string, value: string): void {
    this.setSetting(key, value);
  }

  /** Every setting, for the shell's UI state (`ui.*`). */
  allSettings(): Array<{ key: string; value: string }> {
    return this.db.prepare('SELECT key, value FROM settings').all() as unknown as Array<{
      key: string;
      value: string;
    }>;
  }

  delSetting(key: string): void {
    this.db.prepare('DELETE FROM settings WHERE key = ?').run(key);
  }

  promptRoot(): string {
    return this.setting('prompt_root') ?? DEFAULT_PROMPT_ROOT;
  }

  setPromptRoot(root: string): string {
    const value = (root ?? '').trim() || DEFAULT_PROMPT_ROOT;
    this.setSetting('prompt_root', value);
    return value;
  }

  presets(): JobPreset[] {
    const rows = this.db.prepare('SELECT * FROM job_presets ORDER BY ord, rowid').all() as unknown as PresetRow[];
    return rows.map((r) => ({ id: r.id, key: r.key, label: r.label, prompt: r.prompt, ord: r.ord }));
  }

  preset(id: string): JobPreset | undefined {
    return this.presets().find((p) => p.id === id);
  }

  createPreset(label: string, prompt: string): JobPreset {
    const clean = (label ?? '').trim() || 'Untitled';
    const n = (this.db.prepare('SELECT COUNT(*) AS n FROM job_presets').get() as { n: number }).n;
    const preset: JobPreset = {
      id: `preset-${Date.now().toString(36)}-${n + 1}`,
      key: slug(clean),
      label: clean,
      prompt: (prompt ?? '').trim(),
      ord: n,
    };
    this.db
      .prepare('INSERT INTO job_presets (id, key, label, prompt, created_at, ord) VALUES (?, ?, ?, ?, ?, ?)')
      .run(preset.id, preset.key, preset.label, preset.prompt, Date.now(), preset.ord);
    return preset;
  }

  updatePreset(id: string, patch: { label?: string; prompt?: string }): JobPreset | undefined {
    const preset = this.preset(id);
    if (!preset) return undefined;
    const label = patch.label !== undefined ? patch.label.trim() || preset.label : preset.label;
    // The key is stable: renaming a preset must not break the jobs pointing at it.
    const next: JobPreset = {
      ...preset,
      label,
      prompt: patch.prompt !== undefined ? patch.prompt : preset.prompt,
    };
    this.db.prepare('UPDATE job_presets SET key = ?, label = ?, prompt = ? WHERE id = ?').run(next.key, next.label, next.prompt, id);
    return next;
  }

  deletePreset(id: string): boolean {
    if (!this.preset(id)) return false;
    this.db.prepare('DELETE FROM job_presets WHERE id = ?').run(id);
    return true;
  }

  // ---- plugins (capability packs installed from the marketplace) ----

  plugins(): Plugin[] {
    const rows = this.db.prepare('SELECT * FROM plugins ORDER BY installed_at, rowid').all() as unknown as PluginRow[];
    return rows.map(pluginFromRow);
  }

  plugin(id: string): Plugin | undefined {
    return this.plugins().find((p) => p.id === id);
  }

  /** Install from the marketplace (idempotent); a re-install just re-enables it. */
  installPlugin(entry: CatalogPlugin): Plugin {
    const existing = this.plugin(entry.id);
    if (existing) {
      this.db.prepare('UPDATE plugins SET enabled = 1 WHERE id = ?').run(entry.id);
      return this.plugin(entry.id)!;
    }
    this.db
      .prepare(
        'INSERT INTO plugins (id, name, mark, version, author, category, description, preset, guidance, source, enabled, installed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(entry.id, entry.name, entry.mark, entry.version, entry.author, entry.category, entry.description, entry.preset, entry.guidance, 'catalog', 1, Date.now());
    return this.plugin(entry.id)!;
  }

  setPluginEnabled(id: string, enabled: boolean): Plugin | undefined {
    if (!this.plugin(id)) return undefined;
    this.db.prepare('UPDATE plugins SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
    return this.plugin(id);
  }

  removePlugin(id: string): boolean {
    if (!this.plugin(id)) return false;
    this.db.prepare('DELETE FROM plugins WHERE id = ?').run(id);
    return true;
  }

  /** Enabled plugins contribute their role to the preset pool. */
  pluginPresets(): JobPreset[] {
    return this.plugins()
      .filter((p) => p.enabled && p.preset)
      .map((p, i) => ({ id: `plugin-${p.id}`, key: slug(p.name), label: p.name, prompt: p.preset, ord: 100 + i }));
  }

  /** Extra working guidance from every enabled plugin, for the agent prompt. */
  pluginGuidance(): string[] {
    return this.plugins()
      .filter((p) => p.enabled && p.guidance)
      .map((p) => p.guidance);
  }

  /** The full objective a job runs with: root + matching preset + file/project.
   *  Plugin roles join the pool so a job can take on an installed capability. */
  renderJobPrompt(job: string, ctx: { file?: string; hash?: string } = {}): string {
    return renderPrompt(this.promptRoot(), [...this.presets(), ...this.pluginPresets()], job, ctx);
  }

  todo(id: string): { todo: Project['todos'][number]; project: Project } | undefined {
    for (const project of this.projects()) {
      const todo = project.todos.find((t) => t.id === id);
      if (todo) return { todo, project };
    }
    return undefined;
  }

  actions(projectId: string): AgentAction[] {
    const rows = this.db
      .prepare(
        'SELECT a.* FROM actions a JOIN todos t ON a.todo_id = t.id WHERE t.project_id = ? ORDER BY a.ts DESC, a.rowid DESC',
      )
      .all(projectId) as unknown as ActionRow[];
    return rows.map(actionFromRow);
  }

  thread(todoId: string): Thread | undefined {
    const t = this.db.prepare('SELECT * FROM threads WHERE todo_id = ?').get(todoId) as unknown as ThreadRow | undefined;
    if (!t) return undefined;
    const messages = this.db
      .prepare('SELECT * FROM messages WHERE thread_id = ? ORDER BY ts, rowid')
      .all(t.id) as unknown as Array<{ id: string; role: string; text: string; ts: number }>;
    const actions = this.db
      .prepare('SELECT * FROM actions WHERE thread_id = ? ORDER BY ts DESC, rowid DESC')
      .all(t.id) as unknown as ActionRow[];
    return {
      id: t.id,
      todo_id: t.todo_id,
      title: t.title,
      context_limit: t.context_limit,
      context_used: t.context_used,
      messages: messages.map((m) => ({ id: m.id, role: m.role as ThreadMessage['role'], text: m.text, ts: m.ts })),
      actions: actions.map(actionFromRow),
    };
  }

  listThreads(): Thread[] {
    const rows = this.db.prepare('SELECT todo_id FROM threads ORDER BY rowid').all() as unknown as Array<{ todo_id: string }>;
    return rows.map((r) => this.thread(r.todo_id)!).filter(Boolean);
  }

  snapshot() {
    const projects = this.projects();
    const threads = this.listThreads();
    const actions: Record<string, AgentAction[]> = {};
    for (const p of projects) actions[p.id] = this.actions(p.id);
    return { projects, threads, actions, events: this.listEvents(), jobs: this.jobs(), agents: this.agents(), handoffs: this.handoffs(), messageEdges: this.messageEdges(40, Date.now() - 10 * 60 * 1000), surface: this.surface() };
  }

  // ---- surfaces the agent opens for the person ----

  setSurface(surface: SurfaceRequest): void {
    this.putSetting('surface_last', JSON.stringify(surface));
    notify();
  }

  surface(): SurfaceRequest | null {
    const raw = this.getSetting('surface_last');
    if (!raw) return null;
    try {
      return JSON.parse(raw) as SurfaceRequest;
    } catch {
      return null;
    }
  }

  // ---- timeline (append-only log of every change) ----

  addEvent(e: { kind: string; title: string; detail?: string; project_id?: string; todo_id?: string }): void {
    this.db
      .prepare('INSERT INTO events (ts, kind, title, detail, project_id, todo_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(Date.now(), e.kind, e.title, e.detail ?? null, e.project_id ?? null, e.todo_id ?? null);
    notify();
  }

  listEvents(): TimelineEvent[] {
    const rows = this.db.prepare('SELECT * FROM events ORDER BY ts, id').all() as unknown as TimelineEvent[];
    return rows;
  }

  // ---- connected agents (Interlink: who's on the mesh) ----

  touchAgent(name: string, kind = 'mcp', machine = ''): void {
    const clean = name.trim();
    if (!clean) return;
    const row = this.db.prepare('SELECT name FROM agents WHERE name = ?').get(clean);
    if (row) {
      this.db.prepare('UPDATE agents SET calls = calls + 1, last_seen = ? WHERE name = ?').run(Date.now(), clean);
    } else {
      this.db
        .prepare('INSERT INTO agents (name, machine, kind, calls, last_seen) VALUES (?, ?, ?, 1, ?)')
        .run(clean, machine, kind, Date.now());
      this.addEvent({ kind: 'agent', title: `${clean} connected`, detail: kind === 'mcp' ? 'MCP' : kind });
    }
    notify();
  }

  agents(): ConnectedAgent[] {
    return this.db.prepare('SELECT * FROM agents ORDER BY last_seen DESC').all() as unknown as ConnectedAgent[];
  }

  addSeed(key: string, input: { kind?: SeedKind; content?: string; project_id?: string; intent?: string; tags?: string[] }): Seed {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM seeds').get() as { n: number };
    const seed: Seed = {
      id: `seed-${row.n + 1}-${Date.now().toString(36)}`,
      kind: input.kind ?? 'voice',
      content: (input.content ?? '').trim(),
      created_at: Date.now(),
      project_id: input.project_id,
      intent: input.intent,
      tags: input.tags ?? [],
    };
    this.db
      .prepare('INSERT INTO seeds (id, key, kind, content, created_at, project_id, intent, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(seed.id, key, seed.kind, seed.content, seed.created_at, seed.project_id ?? null, seed.intent ?? null, JSON.stringify(seed.tags));

    if (seed.project_id) {
      const p = this.db.prepare('SELECT seed_ids FROM projects WHERE id = ?').get(seed.project_id) as { seed_ids: string } | undefined;
      if (p) {
        const ids = JSON.parse(p.seed_ids) as string[];
        ids.push(seed.id);
        this.db.prepare('UPDATE projects SET seed_ids = ? WHERE id = ?').run(JSON.stringify(ids), seed.project_id);
      }
    }
    this.addEvent({ kind: 'seed', title: seed.content, detail: seed.kind, project_id: seed.project_id });
    return seed;
  }

  listSeeds(key: string): Seed[] {
    return this.db.prepare('SELECT * FROM seeds WHERE key = ? ORDER BY created_at').all(key) as unknown as Seed[];
  }

  info(key: string) {
    const projects = this.projects();
    return { key, projects: projects.length, seeds: this.listSeeds(key).length };
  }

  // ---- write helpers used by the agent runtime ----

  addAction(
    todoId: string,
    kind: ActionKind,
    label: string,
    extra: { tool?: string; args?: string; result?: string; ms?: number } = {},
  ): AgentAction {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM actions').get() as { n: number };
    const action: AgentAction = { id: `act-${row.n + 1}-${Date.now().toString(36)}`, kind, label, ts: Date.now(), ...extra };
    this.db
      .prepare('INSERT INTO actions (id, thread_id, todo_id, kind, label, ts, tool, args, result, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(action.id, `thread-${todoId}`, todoId, kind, label, action.ts, extra.tool ?? null, extra.args ?? null, extra.result ?? null, extra.ms ?? null);
    notify();
    return action;
  }

  /** Record a file write so the console can replay it as a diff afterwards. */
  addDiff(todoId: string, path: string, before: string, after: string): void {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM diffs').get() as { n: number };
    this.db
      .prepare('INSERT INTO diffs (id, todo_id, path, before, after, ts) VALUES (?, ?, ?, ?, ?, ?)')
      .run(`diff-${row.n + 1}-${Date.now().toString(36)}`, todoId, path, before, after, Date.now());
    notify();
  }

  /** Record a full write so the changes pane can review and rewind it. */
  addChange(
    projectId: string,
    todoId: string,
    path: string,
    before: string,
    after: string,
    beforeExists: boolean,
  ): ChangeRecord {
    const CAP = 1_000_000;
    const truncated = before.length > CAP || after.length > CAP;
    const safeBefore = before.length > CAP ? before.slice(0, CAP) : before;
    const safeAfter = after.length > CAP ? after.slice(0, CAP) : after;
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM changes').get() as { n: number };
    const change: ChangeRecord = {
      id: `change-${row.n + 1}-${Date.now().toString(36)}`,
      project_id: projectId,
      todo_id: todoId,
      path,
      before: safeBefore,
      after: safeAfter,
      before_exists: beforeExists,
      truncated,
      ts: Date.now(),
    };
    this.db
      .prepare(
        'INSERT INTO changes (id, project_id, todo_id, path, before, after, before_exists, truncated, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        change.id,
        change.project_id,
        change.todo_id,
        change.path,
        change.before,
        change.after,
        change.before_exists ? 1 : 0,
        change.truncated ? 1 : 0,
        change.ts,
      );
    // Keep the rewind window bounded: 500 writes is a long working day.
    this.db
      .prepare(
        'DELETE FROM changes WHERE project_id = ? AND id NOT IN (SELECT id FROM changes WHERE project_id = ? ORDER BY ts DESC, rowid DESC LIMIT 500)',
      )
      .run(projectId, projectId);
    notify();
    return change;
  }

  connectors(): ConnectorRecord[] {
    const rows = this.db
      .prepare('SELECT id, kind, name, url, enabled, events, config, created_at FROM connectors ORDER BY created_at, rowid')
      .all() as unknown as Array<{
      id: string;
      kind: ConnectorKind;
      name: string;
      url: string;
      enabled: number;
      events: string;
      config: string;
      created_at: number;
    }>;
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      name: row.name,
      url: row.url,
      enabled: row.enabled === 1,
      events: JSON.parse(row.events || '[]') as ConnectorEvent[],
      config: row.config && row.config !== '{}' ? (JSON.parse(row.config) as EmailConnectorConfig) : undefined,
      created_at: row.created_at,
    }));
  }

  connector(id: string): ConnectorRecord | undefined {
    return this.connectors().find((connector) => connector.id === id);
  }

  saveConnector(input: {
    id?: string;
    kind: ConnectorKind;
    name: string;
    url: string;
    enabled: boolean;
    events: ConnectorEvent[];
    config?: EmailConnectorConfig;
  }): ConnectorRecord {
    const id = input.id?.trim() || `conn-${Date.now().toString(36)}`;
    const created = this.connector(id)?.created_at ?? Date.now();
    this.db
      .prepare(
        'INSERT INTO connectors (id, kind, name, url, enabled, events, config, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, name=excluded.name, url=excluded.url, enabled=excluded.enabled, events=excluded.events, config=excluded.config',
      )
      .run(id, input.kind, input.name, input.url, input.enabled ? 1 : 0, JSON.stringify(input.events), JSON.stringify(input.config ?? {}), created);
    notify();
    return this.connector(id)!;
  }

  deleteConnector(id: string): boolean {
    const info = this.db.prepare('DELETE FROM connectors WHERE id = ?').run(id);
    notify();
    return info.changes > 0;
  }

  ensureChat(projectId: string, id: string, title: string): ChatRecord {
    const now = Date.now();
    const existing = this.chat(id);
    if (existing) {
      this.db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(now, id);
      return { ...existing, updated_at: now };
    }
    const chat: ChatRecord = {
      id,
      project_id: projectId,
      title: title || 'Chat',
      path: '',
      created_at: now,
      updated_at: now,
    };
    this.db
      .prepare('INSERT INTO chats (id, project_id, title, path, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(chat.id, chat.project_id, chat.title, chat.path, chat.created_at, chat.updated_at);
    notify();
    return chat;
  }

  addChatMessage(chatId: string, role: ChatMessageRecord['role'], text: string, ts = Date.now()): void {
    this.db
      .prepare('INSERT INTO chat_messages (chat_id, role, text, ts) VALUES (?, ?, ?, ?)')
      .run(chatId, role, text, ts);
    this.db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(Date.now(), chatId);
    notify();
  }

  /** Every saved conversation, newest first, with the project it belongs to.
   *  The session browser is about finding a chat again, so it cannot be scoped
   *  to whichever project happens to be open. */
  recentChats(limit = 60): Array<ChatRecord & { project: string }> {
    return this.db
      .prepare(
        `SELECT c.id, c.project_id, c.title, c.path, c.created_at, c.updated_at,
                COALESCE(p.title, '') AS project
           FROM chats c LEFT JOIN projects p ON p.id = c.project_id
          ORDER BY c.updated_at DESC, c.rowid DESC
          LIMIT ?`,
      )
      .all(Math.max(1, Math.min(200, limit))) as unknown as Array<ChatRecord & { project: string }>;
  }

  chat(id: string): ChatRecord | undefined {
    return this.db
      .prepare('SELECT id, project_id, title, path, created_at, updated_at FROM chats WHERE id = ?')
      .get(id) as ChatRecord | undefined;
  }

  chats(projectId: string): ChatRecord[] {
    return this.db
      .prepare('SELECT id, project_id, title, path, created_at, updated_at FROM chats WHERE project_id = ? ORDER BY updated_at DESC, rowid DESC')
      .all(projectId) as unknown as ChatRecord[];
  }

  chatMessages(chatId: string): ChatMessageRecord[] {
    return this.db
      .prepare('SELECT chat_id, role, text, ts FROM chat_messages WHERE chat_id = ? ORDER BY id')
      .all(chatId) as unknown as ChatMessageRecord[];
  }

  setChatPath(id: string, path: string): void {
    this.db.prepare('UPDATE chats SET path = ? WHERE id = ?').run(path, id);
  }

  renameChat(id: string, title: string): void {
    this.db.prepare('UPDATE chats SET title = ?, updated_at = ? WHERE id = ?').run(title, Date.now(), id);
    notify();
  }

  /** Remove a conversation and its messages. The caller unlinks the markdown
   *  mirror so the project copy goes with it. */
  deleteChat(id: string): boolean {
    const row = this.db.prepare('SELECT id FROM chats WHERE id = ?').get(id) as { id: string } | undefined;
    if (!row) return false;
    this.db.prepare('DELETE FROM chat_messages WHERE chat_id = ?').run(id);
    this.db.prepare('DELETE FROM chats WHERE id = ?').run(id);
    notify();
    return true;
  }

  /** Full-text-ish search across every saved conversation on this machine. */
  searchChats(query: string, limit = 40): Array<{
    chat_id: string;
    project_id: string;
    title: string;
    text: string;
    ts: number;
    role: string;
  }> {
    const q = query.trim();
    if (q.length < 2) return [];
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    return this.db
      .prepare(
        `SELECT m.chat_id, c.project_id, c.title, m.text, m.ts, m.role
           FROM chat_messages m JOIN chats c ON c.id = m.chat_id
          WHERE m.text LIKE ? ESCAPE '\\'
          ORDER BY m.ts DESC LIMIT ?`,
      )
      .all(like, Math.max(1, Math.min(100, limit))) as unknown as Array<{
      chat_id: string;
      project_id: string;
      title: string;
      text: string;
      ts: number;
      role: string;
    }>;
  }

  /** A project's writes, newest first. */
  changes(projectId: string, limit = 200): ChangeRecord[] {
    const rows = this.db
      .prepare(
        'SELECT id, project_id, todo_id, path, before, after, before_exists, truncated, ts FROM changes WHERE project_id = ? ORDER BY ts DESC, rowid DESC LIMIT ?',
      )
      .all(projectId, Math.max(1, Math.min(1000, limit))) as unknown as Array<{
      id: string;
      project_id: string;
      todo_id: string;
      path: string;
      before: string;
      after: string;
      before_exists: number;
      truncated: number;
      ts: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      project_id: r.project_id,
      todo_id: r.todo_id,
      path: r.path,
      before: r.before,
      after: r.after,
      before_exists: r.before_exists === 1,
      truncated: r.truncated === 1,
      ts: r.ts,
    }));
  }

  /** Every file an agent wrote while working a task, oldest first. */
  diffs(todoId: string): DiffRecord[] {
    const rows = this.db
      .prepare('SELECT id, todo_id, path, before, after, ts FROM diffs WHERE todo_id = ? ORDER BY ts, rowid')
      .all(todoId) as unknown as DiffRow[];
    return rows.map((r) => ({ id: r.id, path: r.path, before: r.before, after: r.after, ts: r.ts }));
  }

  addMessage(todoId: string, role: ThreadMessage['role'], text: string): ThreadMessage {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM messages').get() as { n: number };
    const message: ThreadMessage = { id: `${todoId}-m-${row.n + 1}`, role, text, ts: Date.now() };
    this.db.prepare('INSERT INTO messages (id, thread_id, role, text, ts) VALUES (?, ?, ?, ?, ?)').run(message.id, `thread-${todoId}`, role, text, message.ts);
    notify();
    return message;
  }

  // ---- background jobs (detached chats) ----

  createJob(prompt: string): Job {
    const now = Date.now();
    const id = `job-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    this.db.prepare('INSERT INTO jobs (id, prompt, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, prompt, 'queued', now, now);
    notify('job');
    return { id, prompt, status: 'queued', created_at: now, updated_at: now, messages: [] };
  }

  setJobStatus(id: string, status: JobStatus): void {
    this.db.prepare('UPDATE jobs SET status = ?, updated_at = ? WHERE id = ?').run(status, Date.now(), id);
    notify('job');
  }

  addJobMessage(
    jobId: string,
    role: JobMessage['role'],
    text: string,
    extra: { tool?: string; path?: string; before?: string; after?: string } = {},
  ): JobMessage {
    const n = (this.db.prepare('SELECT COUNT(*) AS n FROM job_messages WHERE job_id = ?').get(jobId) as { n: number }).n;
    const ts = Date.now();
    const msg: JobMessage = { id: `${jobId}-m-${n + 1}`, role, text, ts, ...extra };
    this.db
      .prepare('INSERT INTO job_messages (id, job_id, role, text, tool, path, before, after, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(msg.id, jobId, role, text, extra.tool ?? null, extra.path ?? null, extra.before ?? null, extra.after ?? null, ts);
    this.db.prepare('UPDATE jobs SET updated_at = ? WHERE id = ?').run(ts, jobId);
    notify('job');
    return msg;
  }

  job(id: string): Job | undefined {
    const r = this.db
      .prepare('SELECT * FROM jobs WHERE id = ?')
      .get(id) as unknown as { id: string; prompt: string; status: string; created_at: number; updated_at: number } | undefined;
    if (!r) return undefined;
    const msgs = this.db.prepare('SELECT * FROM job_messages WHERE job_id = ? ORDER BY ts, rowid').all(id) as unknown as Array<{
      id: string; role: string; text: string; tool?: string | null; path?: string | null; before?: string | null; after?: string | null; ts: number;
    }>;
    return {
      id: r.id,
      prompt: r.prompt,
      status: r.status as JobStatus,
      created_at: r.created_at,
      updated_at: r.updated_at,
      messages: msgs.map((m) => ({
        id: m.id,
        role: m.role as JobMessage['role'],
        text: m.text,
        tool: m.tool ?? undefined,
        path: m.path ?? undefined,
        before: m.before ?? undefined,
        after: m.after ?? undefined,
        ts: m.ts,
      })),
    };
  }

  jobs(): Job[] {
    const rows = this.db.prepare('SELECT id FROM jobs ORDER BY created_at DESC').all() as unknown as Array<{ id: string }>;
    return rows.map((r) => this.job(r.id)!).filter(Boolean);
  }

  deleteJob(id: string): void {
    this.db.prepare('DELETE FROM job_messages WHERE job_id = ?').run(id);
    this.db.prepare('DELETE FROM jobs WHERE id = ?').run(id);
    notify('job');
  }

  setTodoState(todoId: string, state: Project['todos'][number]['state'], testedBy?: string) {
    this.db.prepare('UPDATE todos SET state = ?, tested_by = ? WHERE id = ?').run(state, testedBy ?? null, todoId);
    notify();
  }

  // ---- Interlink: the coordination ledger (tasks as a projection) ----

  private todoMap(): Map<string, Project['todos'][number]> {
    const m = new Map<string, Project['todos'][number]>();
    for (const p of this.projects()) for (const t of p.todos) m.set(t.id, t);
    return m;
  }

  private todoRow(id: string): TodoRow | undefined {
    return this.db.prepare('SELECT * FROM todos WHERE id = ?').get(id) as unknown as TodoRow | undefined;
  }

  /** Every task with its projected Interlink state, filtered. */
  ledgerTasks(filter: { project?: string; state?: string; agent?: string } = {}): Array<Project['todos'][number] & { interlink: ReturnType<typeof taskState> }> {
    const byId = this.todoMap();
    let out = [...byId.values()].map((t) => ({ ...t, interlink: taskState(t, byId) }));
    if (filter.project) out = out.filter((t) => t.project_id === filter.project);
    if (filter.state) out = out.filter((t) => t.interlink === filter.state);
    if (filter.agent) out = out.filter((t) => t.owner === filter.agent);
    return out;
  }

  task(id: string): (Project['todos'][number] & { interlink: ReturnType<typeof taskState> }) | undefined {
    const byId = this.todoMap();
    const t = byId.get(id);
    return t ? { ...t, interlink: taskState(t, byId) } : undefined;
  }

  createTask(projectId: string, title: string, dependsOn: string[] = [], resultPath?: string): Project['todos'][number] {
    const project = this.resolveProject(projectId);
    if (!project) {
      const all = this.projects();
      throw new Error(
        all.length === 0
          ? 'no project to add a task to'
          : `no project matches “${projectId}” — use one of: ${all.map((p) => `${p.id} (${p.title})`).join(', ')}`,
      );
    }
    const count = (this.db.prepare('SELECT COUNT(*) AS n FROM todos').get() as { n: number }).n;
    const ord = (this.db.prepare('SELECT COUNT(*) AS n FROM todos WHERE project_id = ?').get(project.id) as { n: number }).n;
    const id = `t${count + 1}`;
    const deps = dependsOn.filter(Boolean);
    const target = resultPath?.trim() || projectDir(project);
    this.db
      .prepare(
        'INSERT INTO todos (id, project_id, ord, title, detail, estimate, slot, state, tested_by, depends_on, result_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, project.id, ord, title, null, null, null, 'timely', null, JSON.stringify(deps), target);
    this.db
      .prepare('INSERT INTO threads (id, todo_id, title, context_used, context_limit) VALUES (?, ?, ?, ?, ?)')
      .run(`thread-${id}`, id, title, 0, 8000);
    this.db
      .prepare('INSERT INTO messages (id, thread_id, role, text, ts) VALUES (?, ?, ?, ?, ?)')
      .run(`${id}-m1`, `thread-${id}`, 'user', `Let's handle “${title}”.`, Date.now());
    this.addEvent({
      kind: 'task',
      title: `created task “${title}”${deps.length ? ` (after ${deps.join(', ')})` : ''}`,
      detail: id,
      project_id: project.id,
      todo_id: id,
    });
    announce({ kind: 'task.created', task_id: id });
    if (deps.length === 0) announce({ kind: 'task.ready', task_id: id });
    return this.todoMap().get(id)!;
  }

  /** Atomic: a `ready` (or previously `flagged`) task can be claimed, exactly once. */
  claimTask(id: string, agentId: string): Project['todos'][number] | undefined {
    const row = this.todoRow(id);
    if (!row || row.state === 'done') return undefined;
    const byId = this.todoMap();
    const t = byId.get(id);
    const st = t ? taskState(t, byId) : undefined;
    if (!t || (st !== 'ready' && st !== 'flagged')) return undefined;
    this.db.prepare('UPDATE todos SET owner = ?, claimed_at = ? WHERE id = ?').run(agentId, Date.now(), id);
    this.addEvent({ kind: 'task', title: `${agentId} claimed “${t.title}”`, detail: id, project_id: row.project_id, todo_id: id });
    announce({ kind: 'task.claimed', task_id: id });
    return this.todoMap().get(id)!;
  }

  finishTask(id: string, summary?: string): { task: Project['todos'][number]; released: string[] } | undefined {
    const row = this.todoRow(id);
    if (!row) return undefined;
    this.setTodoState(id, 'done');
    this.addEvent({ kind: 'task', title: `finished “${row.title}”`, detail: summary || id, project_id: row.project_id, todo_id: id });
    announce({ kind: 'task.finished', task_id: id });
    const released = this.releaseDependents(id);
    return { task: this.todoMap().get(id)!, released };
  }

  flagTask(id: string, detail?: string): Project['todos'][number] | undefined {
    const row = this.todoRow(id);
    if (!row) return undefined;
    this.setTodoState(id, 'overdue');
    this.addEvent({ kind: 'task', title: `flagged “${row.title}”`, detail: detail || id, project_id: row.project_id, todo_id: id });
    announce({ kind: 'task.flagged', task_id: id });
    return this.todoMap().get(id)!;
  }

  /** Release rule: a dependent becomes ready once all of its deps are done. */
  private releaseDependents(doneId: string): string[] {
    const byId = this.todoMap();
    const released: string[] = [];
    for (const t of byId.values()) {
      if (!(t.depends_on ?? []).includes(doneId)) continue;
      if (taskState(t, byId) === 'ready') {
        this.addEvent({ kind: 'task', title: `“${t.title}” is ready`, detail: t.id, project_id: t.project_id, todo_id: t.id });
        announce({ kind: 'task.ready', task_id: t.id });
        released.push(t.id);
      }
    }
    return released;
  }

  bumpContext(todoId: string, add: number) {
    this.db.prepare('UPDATE threads SET context_used = MIN(context_limit, context_used + ?) WHERE todo_id = ?').run(add, todoId);
  }

  setProjectGit(projectId: string, hash: string) {
    this.db.prepare('UPDATE projects SET git = ? WHERE id = ?').run(hash, projectId);
    notify();
  }

  /** Point a project at a real repository worktree (or a direct checkout). */
  setProjectRoot(projectId: string, info: { root: string; repo: string; branch: string }) {
    this.db
      .prepare('UPDATE projects SET root = ?, repo = ?, branch = ? WHERE id = ?')
      .run(info.root, info.repo, info.branch, projectId);
    notify();
  }

  /** Store the project's own commands (test/build/lint/dev). */
  setProjectCommands(projectId: string, commands: Project['commands'] | undefined) {
    this.db
      .prepare('UPDATE projects SET commands = ? WHERE id = ?')
      .run(JSON.stringify(commands ?? {}), projectId);
    notify();
  }

  /** Find the project already attached to a repository, if any. */
  projectByRepo(repo: string): Project | undefined {
    const want = repo.trim();
    if (!want) return undefined;
    return this.projects().find((p) => p.repo === want);
  }

  /**
   * Find a project by id, then by short code, then by title (exact or
   * slugified). Returns undefined rather than guessing — a bad reference must
   * never silently file work into some other project.
   */
  resolveProject(ref?: string): Project | undefined {
    const want = (ref ?? '').trim();
    if (!want) return undefined;
    const all = this.projects();
    const lower = want.toLowerCase();
    return (
      all.find((p) => p.id === want) ??
      all.find((p) => p.code && p.code.toLowerCase() === lower) ??
      all.find((p) => slug(p.title) === lower) ??
      all.find((p) => p.title.toLowerCase() === lower)
    );
  }

  /** Create a new request (task) in a project, with its own thread. */
  createRequest(projectId: string, title: string, estimate?: number, resultPath?: string): Project['todos'][number] {
    const project = this.resolveProject(projectId);
    if (!project) {
      const all = this.projects();
      throw new Error(
        all.length === 0
          ? 'no project to add a request to'
          : `no project matches “${projectId}” — use one of: ${all.map((p) => `${p.id} (${p.title})`).join(', ')}`,
      );
    }
    const count = (this.db.prepare('SELECT COUNT(*) AS n FROM todos').get() as { n: number }).n;
    const ord = (this.db.prepare('SELECT COUNT(*) AS n FROM todos WHERE project_id = ?').get(project.id) as { n: number }).n;
    const id = `r${count + 1}`;
    const target = resultPath?.trim() || projectDir(project);
    this.db
      .prepare('INSERT INTO todos (id, project_id, ord, title, detail, estimate, slot, state, tested_by, result_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, project.id, ord, title, null, estimate ?? null, null, 'timely', null, target);
    this.db
      .prepare('INSERT INTO threads (id, todo_id, title, context_used, context_limit) VALUES (?, ?, ?, ?, ?)')
      .run(`thread-${id}`, id, title, 0, 8000);
    this.db
      .prepare('INSERT INTO messages (id, thread_id, role, text, ts) VALUES (?, ?, ?, ?, ?)')
      .run(`${id}-m1`, `thread-${id}`, 'user', `Let's handle “${title}”.`, Date.now());
    this.addEvent({ kind: 'request', title: `created a request titled “${title}”`, project_id: project.id, todo_id: id });
    // A request with no dependencies is ready — let the conductor see it.
    announce({ kind: 'task.ready', task_id: id });
    return { id, title, state: 'timely', estimate: estimate ?? undefined, result_path: target };
  }

  consultMCP(name: string) {
    this.addEvent({ kind: 'mcp', title: `consulted an MCP for context (${name})`, detail: name });
  }
}

function seedAgentLine(title: string, state: string): string {
  if (state === 'done') return `Done and tested — “${title}” passed.`;
  if (state === 'overdue') return `“${title}” slipped; want me to cut scope or push the deadline?`;
  return `Working through “${title}” now.`;
}

interface ActionRow {
  id: string;
  kind: string;
  label: string;
  ts: number;
  tool?: string | null;
  args?: string | null;
  result?: string | null;
  ms?: number | null;
}

function actionFromRow(a: ActionRow): AgentAction {
  return {
    id: a.id,
    kind: a.kind as ActionKind,
    label: a.label,
    ts: a.ts,
    tool: a.tool ?? undefined,
    args: a.args ?? undefined,
    result: a.result ?? undefined,
    ms: a.ms ?? undefined,
  };
}

function pluginFromRow(r: PluginRow): Plugin {
  return {
    id: r.id,
    name: r.name,
    mark: r.mark,
    version: r.version,
    author: r.author,
    category: r.category as Plugin['category'],
    description: r.description,
    preset: r.preset,
    guidance: r.guidance,
    source: r.source,
    enabled: !!r.enabled,
    installed_at: r.installed_at,
  };
}

/** A short 5-char alphanumeric code derived from a seed string. */
function shortCode(seed: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  let out = '';
  let x = h >>> 0;
  for (let i = 0; i < 5; i++) {
    out += alphabet[x % 36];
    x = Math.floor(x / 36);
  }
  return out;
}

export function openStore(path: string): Store {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  return new Store(db);
}
