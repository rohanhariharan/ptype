import { DatabaseSync } from 'node:sqlite';
import { SAMPLE_PROJECTS } from './data';
import type { ActionKind, AgentAction, Project, Seed, SeedKind, Thread, ThreadMessage } from '../os';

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
`;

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

/**
 * SQLite-backed store. The ledger is the single source of truth now: projects,
 * todos, seeds, threads, messages and Pip's real actions all live here.
 */
export class Store {
  constructor(private db: DatabaseSync) {
    this.db.exec(SCHEMA);
    this.migrate();
    this.seedIfEmpty();
  }

  /** Bring an older ledger up to date: projects gained description and code. */
  private migrate() {
    const cols = this.db.prepare('PRAGMA table_info(projects)').all() as unknown as Array<{ name: string }>;
    const names = new Set(cols.map((c) => c.name));
    if (!names.has('description')) this.db.exec("ALTER TABLE projects ADD COLUMN description TEXT NOT NULL DEFAULT ''");
    if (!names.has('code')) this.db.exec("ALTER TABLE projects ADD COLUMN code TEXT NOT NULL DEFAULT ''");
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
    for (const t of ['actions', 'messages', 'threads', 'seeds', 'todos', 'projects', 'events']) {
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
      .all(projectId) as unknown as Array<{ id: string; kind: string; label: string; ts: number }>;
    return rows.map((r) => ({ id: r.id, kind: r.kind as ActionKind, label: r.label, ts: r.ts }));
  }

  thread(todoId: string): Thread | undefined {
    const t = this.db.prepare('SELECT * FROM threads WHERE todo_id = ?').get(todoId) as unknown as ThreadRow | undefined;
    if (!t) return undefined;
    const messages = this.db
      .prepare('SELECT * FROM messages WHERE thread_id = ? ORDER BY ts, rowid')
      .all(t.id) as unknown as Array<{ id: string; role: string; text: string; ts: number }>;
    const actions = this.db
      .prepare('SELECT * FROM actions WHERE thread_id = ? ORDER BY ts DESC, rowid DESC')
      .all(t.id) as unknown as Array<{ id: string; kind: string; label: string; ts: number }>;
    return {
      id: t.id,
      todo_id: t.todo_id,
      title: t.title,
      context_limit: t.context_limit,
      context_used: t.context_used,
      messages: messages.map((m) => ({ id: m.id, role: m.role as ThreadMessage['role'], text: m.text, ts: m.ts })),
      actions: actions.map((a) => ({ id: a.id, kind: a.kind as ActionKind, label: a.label, ts: a.ts })),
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
    return { projects, threads, actions, events: this.listEvents() };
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

  addAction(todoId: string, kind: ActionKind, label: string): AgentAction {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM actions').get() as { n: number };
    const action: AgentAction = { id: `act-${row.n + 1}-${Date.now().toString(36)}`, kind, label, ts: Date.now() };
    this.db
      .prepare('INSERT INTO actions (id, thread_id, todo_id, kind, label, ts) VALUES (?, ?, ?, ?, ?, ?)')
      .run(action.id, `thread-${todoId}`, todoId, kind, label, action.ts);
    return action;
  }

  addMessage(todoId: string, role: ThreadMessage['role'], text: string): ThreadMessage {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM messages').get() as { n: number };
    const message: ThreadMessage = { id: `${todoId}-m-${row.n + 1}`, role, text, ts: Date.now() };
    this.db.prepare('INSERT INTO messages (id, thread_id, role, text, ts) VALUES (?, ?, ?, ?, ?)').run(message.id, `thread-${todoId}`, role, text, message.ts);
    return message;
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

  /** Create a new request (task) in a project, with its own thread. */
  createRequest(projectId: string, title: string, estimate?: number): Project['todos'][number] {
    const project = this.project(projectId) ?? this.projects()[0];
    if (!project) throw new Error('no project to add a request to');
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
