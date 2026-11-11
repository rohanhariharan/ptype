/**
 * Local RAG: index the project workspaces into chunks + embeddings, retrieve
 * with citations, and expose the backlink graph the RAG pane draws.
 *
 * Everything stays on this machine: files are read from ~/ptype/<project>,
 * embeddings come from a local Ollama model, and vectors live in the same
 * SQLite file as the ledger.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { getProvider } from './llm';
import type { Store } from './store';
import { projectDir } from './workspace';

export type RagKind = 'index' | 'source' | 'chunk' | 'memory';

export interface RagNode {
  id: string;
  label: string;
  kind: RagKind;
  /** Which island the node belongs to (project id, or "agent-memory"). */
  group?: string;
}

export interface RagEdge {
  a: string;
  b: string;
}

export interface RagProgress {
  running: boolean;
  phase: 'idle' | 'scanning' | 'chunking' | 'embedding' | 'done' | 'error';
  done: number;
  total: number;
  startedAt: number | null;
  finishedAt: number | null;
  error?: string;
}

export interface RagStatus {
  chunks: number;
  files: number;
  projects: number;
  model: string;
  embedded: boolean;
  lastIndexed: string | null;
  progress: RagProgress;
}

export interface RagResult {
  path: string;
  rel: string;
  project: string;
  start: number;
  end: number;
  text: string;
  score: number;
  chunkId: string;
}

const EMBED_MODEL = 'nomic-embed-text';

let indexState: RagProgress = {
  running: false,
  phase: 'idle',
  done: 0,
  total: 0,
  startedAt: null,
  finishedAt: null,
};
let indexRun: Promise<unknown> | null = null;

export function indexProgress(): RagProgress {
  return { ...indexState };
}
const STOP = new Set(['the','and','for','with','that','this','from','how','does','are','was','were','what','when','where','why','into','your','our','its','has','have','had','not','but','all','any','can','will','would','should','could','about','using','use','used','over','under','than','then','them','they','their','there','here','also','more','most','some','such','only','very','just','like','get','got','one','two']);
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'target',
  '.next',
  '.engine-build',
  'binaries',
  'coverage',
  '.cache',
  'out',
]);
const TEXT_EXT = new Set([
  '.md', '.txt', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css',
  '.html', '.py', '.go', '.rs', '.yaml', '.yml', '.toml', '.sh', '.sql', '.csv',
]);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS rag_chunks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  project TEXT NOT NULL,
  path TEXT NOT NULL,
  rel TEXT NOT NULL,
  start_line INTEGER NOT NULL,
  end_line INTEGER NOT NULL,
  text TEXT NOT NULL,
  hash TEXT NOT NULL,
  embedding BLOB
);
CREATE INDEX IF NOT EXISTS rag_chunks_path ON rag_chunks(path);
CREATE TABLE IF NOT EXISTS rag_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

interface ChunkRow {
  id: string;
  project_id: string;
  project: string;
  path: string;
  rel: string;
  start_line: number;
  end_line: number;
  text: string;
  hash: string;
  embedding: Uint8Array | null;
}

interface FileEntry {
  path: string;
  rel: string;
  text: string;
}

function db(store: Store) {
  const d = store.database();
  d.exec(SCHEMA);
  return d;
}

function meta(store: Store, key: string): string | undefined {
  const row = db(store).prepare('SELECT value FROM rag_meta WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value;
}

function setMeta(store: Store, key: string, value: string): void {
  db(store).prepare('INSERT OR REPLACE INTO rag_meta (key, value) VALUES (?, ?)').run(key, value);
}

function walk(dir: string, base = dir, depth = 0): FileEntry[] {
  if (depth > 4) return [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: FileEntry[] = [];
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) out.push(...walk(full, base, depth + 1));
      continue;
    }
    if (!TEXT_EXT.has(extname(e.name).toLowerCase())) continue;
    try {
      const st = statSync(full);
      if (!st.isFile() || st.size === 0 || st.size > 256 * 1024) continue;
    } catch {
      continue;
    }
    try {
      out.push({ path: full, rel: relative(base, full), text: readFileSync(full, 'utf8') });
    } catch {
      /* unreadable */
    }
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

function chunkText(text: string): { start: number; end: number; text: string }[] {
  const lines = text.split('\n');
  const size = 50;
  const overlap = 10;
  const out: { start: number; end: number; text: string }[] = [];
  for (let i = 0; i < lines.length; i += size - overlap) {
    const end = Math.min(lines.length, i + size);
    const body = lines.slice(i, end).join('\n');
    if (body.trim()) out.push({ start: i + 1, end, text: body });
    if (end >= lines.length) break;
  }
  return out;
}

function toBlob(vec: number[]): Uint8Array {
  return new Uint8Array(new Float32Array(vec).buffer);
}

function fromBlob(buf: Uint8Array): Float32Array {
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
}

function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

async function embed(texts: string[]): Promise<number[][] | null> {
  const provider = getProvider();
  if (provider.kind !== 'ollama') return null;
  const base = provider.url.replace(/\/$/, '');
  try {
    const res = await fetch(`${base}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: EMBED_MODEL, input: texts }),
    });
    if (res.ok) {
      const body = (await res.json()) as { embeddings?: number[][] };
      if (Array.isArray(body.embeddings)) return body.embeddings;
    }
  } catch {
    /* try the legacy endpoint */
  }
  const out: number[][] = [];
  for (const text of texts) {
    try {
      const res = await fetch(`${base}/api/embeddings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: EMBED_MODEL, prompt: text }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { embedding?: number[] };
      if (!Array.isArray(body.embedding)) return null;
      out.push(body.embedding);
    } catch {
      return null;
    }
  }
  return out;
}

export async function indexWorkspace(
  store: Store,
  onProgress?: (p: Partial<RagProgress>) => void,
): Promise<RagStatus> {
  const d = db(store);
  d.exec('DELETE FROM rag_chunks');
  onProgress?.({ phase: 'scanning', done: 0, total: 0 });

  const files: { project: { id: string; title: string }; file: FileEntry }[] = [];
  for (const project of store.projects()) {
    for (const file of walk(projectDir(project)).slice(0, 40)) {
      files.push({ project, file });
    }
  }

  onProgress?.({ phase: 'chunking', done: 0, total: 0 });
  const chunks: { project: { id: string; title: string }; file: FileEntry; start: number; end: number; text: string }[] = [];
  for (const { project, file } of files) {
    for (const c of chunkText(file.text)) chunks.push({ project, file, ...c });
  }

  const insert = d.prepare(
    'INSERT OR REPLACE INTO rag_chunks (id, project_id, project, path, rel, start_line, end_line, text, hash, embedding) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );

  let embedded = true;
  onProgress?.({ phase: 'embedding', done: 0, total: chunks.length });
  for (let i = 0; i < chunks.length; i += 16) {
    const batch = chunks.slice(i, i + 16);
    const vectors = await embed(batch.map((c) => c.text));
    if (!vectors) embedded = false;
    batch.forEach((c, j) => {
      const hash = createHash('sha1').update(c.text).digest('hex').slice(0, 12);
      const id = `c:${hash}:${c.start}`;
      const vec = vectors?.[j] ? toBlob(vectors[j]) : null;
      insert.run(id, c.project.id, c.project.title, c.file.path, c.file.rel, c.start, c.end, c.text, hash, vec);
    });
    onProgress?.({ phase: 'embedding', done: Math.min(chunks.length, i + batch.length), total: chunks.length });
  }

  setMeta(store, 'model', EMBED_MODEL);
  setMeta(store, 'embedded', embedded ? '1' : '0');
  setMeta(store, 'last_indexed', new Date().toISOString());
  setMeta(store, 'chunks', String(chunks.length));
  return status(store);
}

/** Start indexing in the background so the surface can show progress + ETA. */
export function startIndex(store: Store): RagProgress {
  if (indexRun) return indexProgress();
  indexState = {
    running: true,
    phase: 'scanning',
    done: 0,
    total: 0,
    startedAt: Date.now(),
    finishedAt: null,
  };
  indexRun = indexWorkspace(store, (p) => {
    indexState = { ...indexState, ...p };
  })
    .then(() => {
      indexState = { ...indexState, running: false, phase: 'done', finishedAt: Date.now(), done: indexState.total };
      return status(store);
    })
    .catch((err) => {
      indexState = {
        ...indexState,
        running: false,
        phase: 'error',
        finishedAt: Date.now(),
        error: err instanceof Error ? err.message : String(err),
      };
    })
    .finally(() => {
      indexRun = null;
    });
  return indexProgress();
}

export function status(store: Store): RagStatus {
  const d = db(store);
  const chunks = (d.prepare('SELECT COUNT(*) AS c FROM rag_chunks').get() as { c: number }).c;
  const files = (d.prepare('SELECT COUNT(DISTINCT path) AS c FROM rag_chunks').get() as { c: number }).c;
  return {
    chunks,
    files,
    projects: store.projects().length,
    model: meta(store, 'model') ?? EMBED_MODEL,
    embedded: meta(store, 'embedded') === '1',
    lastIndexed: meta(store, 'last_indexed') ?? null,
    progress: indexProgress(),
  };
}

export async function query(store: Store, text: string, k = 6, project?: string): Promise<RagResult[]> {
  const clean = (text ?? '').trim();
  if (!clean) return [];
  const allRows = db(store).prepare('SELECT * FROM rag_chunks').all() as unknown as ChunkRow[];
  const wanted = (project ?? '').trim();
  const rows = wanted ? allRows.filter((r) => r.project === wanted) : allRows;
  if (!rows.length) return [];

  const qvec = (await embed([clean]))?.[0] ?? null;
  const tokens = clean
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length > 3 && !STOP.has(t));

  const scored = rows.map((r) => {
    let score = 0;
    if (qvec && r.embedding) {
      score = cosine(qvec, fromBlob(r.embedding));
    } else {
      const lower = r.text.toLowerCase();
      const rel = r.rel.toLowerCase();
      let hits = 0;
      for (const t of tokens) if (lower.includes(t)) hits++;
      let bonus = 0;
      for (const t of tokens) if (rel.includes(t)) bonus += 0.4;
      score = (tokens.length ? hits / tokens.length : 0) + bonus;
    }
    return { r, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(20, k)))
    .filter((x) => x.score > 0)
    .map(({ r, score }) => ({
      path: r.path,
      rel: r.rel,
      project: r.project,
      start: r.start_line,
      end: r.end_line,
      text: r.text,
      score,
      chunkId: r.id,
    }));
}

export function graph(store: Store): { nodes: RagNode[]; edges: RagEdge[]; status: RagStatus } {
  const nodes: RagNode[] = [];
  const edges: RagEdge[] = [];
  const seen = new Set<string>();
  const addNode = (n: RagNode) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    nodes.push(n);
  };
  const addEdge = (a: string, b: string) => {
    if (a !== b) edges.push({ a, b });
  };

  const projects = store.projects();
  for (const p of projects) addNode({ id: `p:${p.id}`, label: p.title.slice(0, 26), kind: 'index', group: p.id });

  const filesByProject = new Map<string, FileEntry[]>();
  for (const p of projects) {
    const files = walk(projectDir(p)).slice(0, 8);
    filesByProject.set(p.id, files);
    for (const f of files) {
      const id = `f:${p.id}:${f.rel}`;
      addNode({ id, label: f.rel.slice(0, 24), kind: 'source', group: p.id });
      addEdge(`p:${p.id}`, id);
    }
  }

  // chunks: at most two per file, so the graph stays readable
  const rows = db(store).prepare('SELECT id, project_id, rel, start_line, end_line, text FROM rag_chunks ORDER BY rel, start_line').all() as unknown as {
    id: string; project_id: string; rel: string; start_line: number; end_line: number; text: string;
  }[];
  const perFile = new Map<string, number>();
  for (const r of rows) {
    const n = perFile.get(r.rel) ?? 0;
    if (n >= 2) continue;
    perFile.set(r.rel, n + 1);
    const id = `c:${r.id}`;
    addNode({ id, label: `${r.rel}#L${r.start_line}`, kind: 'chunk', group: r.project_id });
    addEdge(`f:${r.project_id}:${r.rel}`, id);
  }

  // recent events, attached to their project
  const events = store.listEvents().filter((e) => e.project_id).slice(-8);
  for (const e of events) {
    if (!e.project_id || !seen.has(`p:${e.project_id}`)) continue;
    addNode({ id: `e:${e.id}`, label: e.title.slice(0, 26), kind: 'memory', group: e.project_id });
    addEdge(`p:${e.project_id}`, `e:${e.id}`);
  }

  // Memories: project-scoped ones hang off their project; the agent's and global
  // facts get their own island. Every one is clickable (opens its .md file).
  try {
    const memRows = db(store)
      .prepare('SELECT id, text, scope, project_id, agent FROM memories ORDER BY updated_at DESC LIMIT 40')
      .all() as unknown as { id: string; text: string; scope: string; project_id: string | null; agent: string | null }[];
    let agentHub = false;
    for (const m of memRows) {
      const inProject = m.scope === 'project' && m.project_id && seen.has(`p:${m.project_id}`);
      if (inProject) {
        addNode({ id: `m:${m.id}`, label: m.text.slice(0, 24), kind: 'memory', group: m.project_id! });
        addEdge(`p:${m.project_id}`, `m:${m.id}`);
        continue;
      }
      if (m.scope === 'global' || m.agent === 'pip') {
        if (!agentHub) {
          addNode({ id: 'mem:agent', label: "agent memory", kind: 'index', group: 'agent-memory' });
          agentHub = true;
        }
        addNode({ id: `m:${m.id}`, label: m.text.slice(0, 24), kind: 'memory', group: 'agent-memory' });
        addEdge('mem:agent', `m:${m.id}`);
      }
    }
  } catch {
    /* memories table not created yet */
  }

  // mention backlinks: a chunk that names another file links to it
  const names = [...filesByProject.entries()].flatMap(([pid, files]) => files.map((f) => ({ pid, name: f.rel.split('/').pop() ?? f.rel, id: `f:${pid}:${f.rel}` })));
  for (const r of rows) {
    const chunkId = `c:${r.id}`;
    if (!seen.has(chunkId)) continue;
    let links = 0;
    for (const target of names) {
      if (links >= 2) break;
      if (target.pid !== r.project_id) continue;
      if (r.rel.split('/').pop() === target.name) continue;
      if (target.name.length < 4) continue;
      if (r.text.includes(target.name)) {
        addEdge(chunkId, target.id);
        links++;
      }
    }
  }

  return { nodes, edges, status: status(store) };
}
