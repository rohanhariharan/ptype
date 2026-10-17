import { DatabaseSync } from 'node:sqlite';
import { SAMPLE_PROJECTS } from './data';
import { DEFAULT_PRESETS, DEFAULT_PROMPT_ROOT, renderPrompt, slug } from './prompts';
import type { CatalogPlugin, Plugin } from './plugins';
import type { ActionKind, AgentAction, Job, JobMessage, JobPreset, JobStatus, Pip, Project, Seed, SeedKind, Thread, ThreadMessage } from '../os';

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
  git TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS todos (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, ord INTEGER NOT NULL,
  title TEXT NOT NULL, detail TEXT, estimate INTEGER, slot INTEGER,
  state TEXT NOT NULL, tested_by TEXT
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
CREATE TABLE IF NOT EXISTS pips (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT 'rainbow',
  model TEXT NOT NULL DEFAULT '', job TEXT NOT NULL DEFAULT '',
  project_id TEXT, created_at INTEGER NOT NULL, ord INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS job_presets (
  id TEXT PRIMARY KEY, key TEXT NOT NULL, label TEXT NOT NULL, prompt TEXT NOT NULL,
  created_at INTEGER NOT NULL, ord INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS diffs (
  id TEXT PRIMARY KEY, todo_id TEXT NOT NULL, path TEXT NOT NULL,
  before TEXT NOT NULL, after TEXT NOT NULL, ts INTEGER NOT NULL
);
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
`;

export const MAX_PIPS = 5;

export interface TimelineEvent {
  id: number;
  ts: number;
  kind: string;
  title: string;
  detail?: string;
  project_id?: string;
  todo_id?: string;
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
}
interface ThreadRow {
  id: string;
  todo_id: string;
  title: string;
  context_used: number;
  context_limit: number;
}
interface PipRow {
  id: string;
  name: string;
  color: string;
  model: string;
  job: string;
  project_id: string | null;
  created_at: number;
  ord: number;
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

/**
 * SQLite-backed store. The ledger is the single source of truth now: projects,
 * todos, seeds, threads, messages and Pip's real actions all live here.
 */
export class Store {
  constructor(private db: DatabaseSync) {
    this.db.exec(SCHEMA);
    this.migrate();
    this.seedIfEmpty();
    this.seedPresets();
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
    // actions gained the trajectory fields (tool / args / result / ms)
    const acols = this.db.prepare('PRAGMA table_info(actions)').all() as unknown as Array<{ name: string }>;
    const anames = new Set(acols.map((c) => c.name));
    if (!anames.has('tool')) this.db.exec('ALTER TABLE actions ADD COLUMN tool TEXT');
    if (!anames.has('args')) this.db.exec('ALTER TABLE actions ADD COLUMN args TEXT');
    if (!anames.has('result')) this.db.exec('ALTER TABLE actions ADD COLUMN result TEXT');
    if (!anames.has('ms')) this.db.exec('ALTER TABLE actions ADD COLUMN ms INTEGER');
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
      todos: (this.db.prepare('SELECT * FROM todos WHERE project_id = ? ORDER BY ord').all(r.id) as unknown as TodoRow[]).map(
        (t) => ({
          id: t.id,
          title: t.title,
          detail: t.detail ?? undefined,
          estimate: t.estimate ?? undefined,
          slot: t.slot ?? undefined,
          state: t.state as Project['todos'][number]['state'],
          tested_by: t.tested_by ?? undefined,
        }),
      ),
    }));
  }

  project(id: string): Project | undefined {
    return this.projects().find((p) => p.id === id);
  }

  // ---- pips (up to five little workers, each with its own model) ----

  pips(): Pip[] {
    const rows = this.db.prepare('SELECT * FROM pips ORDER BY ord, rowid').all() as unknown as PipRow[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color as Pip['color'],
      model: r.model,
      job: r.job,
      project_id: r.project_id ?? undefined,
      created_at: r.created_at,
      ord: r.ord,
    }));
  }

  pip(id: string): Pip | undefined {
    return this.pips().find((p) => p.id === id);
  }

  createPip(input: { name?: string; color?: string; model?: string; job?: string; project_id?: string | null }): Pip {
    const n = (this.db.prepare('SELECT COUNT(*) AS n FROM pips').get() as { n: number }).n;
    if (n >= MAX_PIPS) throw new Error(`up to ${MAX_PIPS} pips`);
    const id = `pip-${Date.now().toString(36)}-${n + 1}`;
    const pip: Pip = {
      id,
      name: (input.name ?? '').trim() || `Pip ${n + 1}`,
      color: (input.color as Pip['color']) ?? 'rainbow',
      model: input.model ?? '',
      job: (input.job ?? '').trim(),
      project_id: input.project_id ?? undefined,
      created_at: Date.now(),
      ord: n,
    };
    this.db
      .prepare('INSERT INTO pips (id, name, color, model, job, project_id, created_at, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(pip.id, pip.name, pip.color, pip.model, pip.job, pip.project_id ?? null, pip.created_at, pip.ord);
    this.addEvent({ kind: 'pip', title: `hatched “${pip.name}”`, detail: pip.model || 'default model' });
    return pip;
  }

  updatePip(id: string, patch: { name?: string; color?: string; model?: string; job?: string; project_id?: string | null }): Pip | undefined {
    const pip = this.pip(id);
    if (!pip) return undefined;
    const next: Pip = {
      ...pip,
      name: patch.name !== undefined ? patch.name.trim() || pip.name : pip.name,
      color: patch.color !== undefined ? (patch.color as Pip['color']) : pip.color,
      model: patch.model !== undefined ? patch.model : pip.model,
      job: patch.job !== undefined ? patch.job : pip.job,
      project_id: patch.project_id !== undefined ? patch.project_id ?? undefined : pip.project_id,
    };
    this.db
      .prepare('UPDATE pips SET name = ?, color = ?, model = ?, job = ?, project_id = ? WHERE id = ?')
      .run(next.name, next.color, next.model, next.job, next.project_id ?? null, id);
    return next;
  }

  deletePip(id: string): boolean {
    const pip = this.pip(id);
    if (!pip) return false;
    this.db.prepare('DELETE FROM pips WHERE id = ?').run(id);
    this.addEvent({ kind: 'pip', title: `retired “${pip.name}”` });
    return true;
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
    // The key is stable: renaming a preset must not break the pips pointing at it.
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

  /** Enabled plugins contribute their job role to the pips' preset pool. */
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

  /** The full objective a pip runs with: root + matching preset + file/project.
   *  Plugin roles join the pool so a pip can take on an installed capability. */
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
    return { projects, threads, actions, events: this.listEvents(), jobs: this.jobs() };
  }

  // ---- timeline (append-only log of every change) ----

  addEvent(e: { kind: string; title: string; detail?: string; project_id?: string; todo_id?: string }): void {
    this.db
      .prepare('INSERT INTO events (ts, kind, title, detail, project_id, todo_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(Date.now(), e.kind, e.title, e.detail ?? null, e.project_id ?? null, e.todo_id ?? null);
  }

  listEvents(): TimelineEvent[] {
    const rows = this.db.prepare('SELECT * FROM events ORDER BY ts, id').all() as unknown as TimelineEvent[];
    return rows;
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
    return action;
  }

  /** Record a file write so the console can replay it as a diff afterwards. */
  addDiff(todoId: string, path: string, before: string, after: string): void {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM diffs').get() as { n: number };
    this.db
      .prepare('INSERT INTO diffs (id, todo_id, path, before, after, ts) VALUES (?, ?, ?, ?, ?, ?)')
      .run(`diff-${row.n + 1}-${Date.now().toString(36)}`, todoId, path, before, after, Date.now());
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
    return message;
  }

  // ---- background jobs (detached chats) ----

  createJob(prompt: string): Job {
    const now = Date.now();
    const id = `job-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    this.db.prepare('INSERT INTO jobs (id, prompt, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, prompt, 'queued', now, now);
    return { id, prompt, status: 'queued', created_at: now, updated_at: now, messages: [] };
  }

  setJobStatus(id: string, status: JobStatus): void {
    this.db.prepare('UPDATE jobs SET status = ?, updated_at = ? WHERE id = ?').run(status, Date.now(), id);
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
  }

  setTodoState(todoId: string, state: Project['todos'][number]['state'], testedBy?: string) {
    this.db.prepare('UPDATE todos SET state = ?, tested_by = ? WHERE id = ?').run(state, testedBy ?? null, todoId);
  }

  bumpContext(todoId: string, add: number) {
    this.db.prepare('UPDATE threads SET context_used = MIN(context_limit, context_used + ?) WHERE todo_id = ?').run(add, todoId);
  }

  setProjectGit(projectId: string, hash: string) {
    this.db.prepare('UPDATE projects SET git = ? WHERE id = ?').run(hash, projectId);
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
  createRequest(projectId: string, title: string, estimate?: number): Project['todos'][number] {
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
    this.db
      .prepare('INSERT INTO todos (id, project_id, ord, title, detail, estimate, slot, state, tested_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, project.id, ord, title, null, estimate ?? null, null, 'timely', null);
    this.db
      .prepare('INSERT INTO threads (id, todo_id, title, context_used, context_limit) VALUES (?, ?, ?, ?, ?)')
      .run(`thread-${id}`, id, title, 0, 8000);
    this.db
      .prepare('INSERT INTO messages (id, thread_id, role, text, ts) VALUES (?, ?, ?, ?, ?)')
      .run(`${id}-m1`, `thread-${id}`, 'user', `Let's handle “${title}”.`, Date.now());
    this.addEvent({ kind: 'request', title: `created a request titled “${title}”`, project_id: project.id, todo_id: id });
    return { id, title, state: 'timely', estimate: estimate ?? undefined };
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
