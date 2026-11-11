import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, normalize } from 'node:path';

/**
 * Where the agent's work actually lands. Unlike the throwaway sandbox, this is
 * a real, project-scoped directory under the user's home so the output is a
 * file they can open.
 *
 *   ~/ptype/<project-slug>/
 */
export function rootDir(): string {
  return process.env.PTYPE_HOME ?? join(homedir(), 'ptype');
}

export function projectSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40) || 'project';
}

/** The directory a project's work lands in. A project that was opened from a
 *  real repository carries an absolute `root` (a worktree or the checkout
 *  itself); otherwise it lives under ~/ptype/<slug>. Accepting either a title
 *  or a project keeps every older caller working. */
export function projectDir(project: string | { title: string; root?: string }): string {
  if (typeof project !== 'string' && project.root && project.root.trim()) {
    return normalize(project.root.trim());
  }
  const title = typeof project === 'string' ? project : project.title;
  return join(rootDir(), projectSlug(title));
}

export function write(dir: string, name: string, content: string): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  writeFileSync(path, content, 'utf8');
  return path;
}

export function read(path: string): { bytes: number; text: string } {
  const text = readFileSync(path, 'utf8');
  return { bytes: Buffer.byteLength(text, 'utf8'), text };
}

function expandPath(input: string): string {
  const raw = input.trim();
  if (raw === '~') return homedir();
  if (raw.startsWith('~/')) return join(homedir(), raw.slice(2));
  if (raw.startsWith('/')) return raw;
  return join(homedir(), raw);
}

export interface PathInfo {
  path: string;
  name: string;
  exists: boolean;
  isDir: boolean;
  isFile: boolean;
  bytes: number;
  kind: 'file' | 'folder' | 'missing';
}

/** Read-only inspection of a request's declared result path. */
export function pathInfo(input: string): PathInfo {
  const abs = normalize(expandPath(input));
  const name = basename(abs) || abs;
  try {
    const st = statSync(abs);
    const isDir = st.isDirectory();
    return {
      path: abs,
      name,
      exists: true,
      isDir,
      isFile: st.isFile(),
      bytes: st.isFile() ? st.size : 0,
      kind: isDir ? 'folder' : 'file',
    };
  } catch {
    const looksFolder = input.trim().endsWith('/') || !extname(name);
    return {
      path: abs,
      name,
      exists: false,
      isDir: false,
      isFile: false,
      bytes: 0,
      kind: looksFolder ? 'folder' : 'file',
    };
  }
}

/** Reveal any declared result path in Finder without requiring a project scope. */
export function revealPath(input: string): void {
  const abs = normalize(expandPath(input));
  if (!existsSync(abs)) {
    const parent = dirname(abs);
    if (!existsSync(parent)) return;
  }
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  const args = process.platform === 'darwin' ? ['-R', abs] : [abs];
  execFile(cmd, args, () => {});
}

/** Open the result itself with the user's default application. */
export function openPath(input: string): void {
  const abs = normalize(expandPath(input));
  if (!existsSync(abs)) return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', abs] : [abs];
  execFile(cmd, args, () => {});
}

export function test(path: string): { pass: boolean; detail: string } {
  try {
    const st = statSync(path);
    if (!st.isFile() || st.size === 0) return { pass: false, detail: 'empty or not a file' };
    return { pass: true, detail: `${st.size} bytes` };
  } catch {
    return { pass: false, detail: 'missing' };
  }
}

export function list(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

export interface FileEntry {
  path: string;
  bytes: number;
  mtime: number;
}

const SKIP = new Set(['.git', 'node_modules', '.DS_Store', '.venv', '__pycache__', 'dist', 'build']);

/** Everything the agent actually produced, newest first. Shallow guard: 600 files. */
export function tree(dir: string, limit = 600): FileEntry[] {
  const out: FileEntry[] = [];
  const walk = (base: string, rel: string) => {
    if (out.length >= limit) return;
    let names: string[];
    try {
      names = readdirSync(join(base, rel));
    } catch {
      return;
    }
    for (const name of names) {
      if (out.length >= limit || SKIP.has(name)) continue;
      const r = rel ? `${rel}/${name}` : name;
      let st;
      try {
        st = statSync(join(base, r));
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(base, r);
      else out.push({ path: r, bytes: st.size, mtime: st.mtimeMs });
    }
  };
  walk(dir, '');
  return out.sort((a, b) => b.mtime - a.mtime);
}

const TEXT_EXT = new Set([
  '.py', '.md', '.txt', '.toml', '.json', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
  '.css', '.html', '.yml', '.yaml', '.sh', '.csv', '.ini', '.cfg',
]);

/** A compact read-only snapshot of the workspace for the model's first turn.
 *  Small models list directories forever otherwise; giving them the actual
 *  files up front lets them write on the first or second step. */
export function digest(dir: string, maxFiles = 18, maxChars = 24_000): string {
  const parts: string[] = [];
  let used = 0;
  for (const entry of tree(dir, maxFiles * 3)) {
    if (parts.length >= maxFiles || used >= maxChars) break;
    const ext = extname(entry.path).toLowerCase();
    if (!TEXT_EXT.has(ext) || entry.bytes > 120_000) continue;
    let text = '';
    try {
      text = readFileSync(join(dir, entry.path), 'utf8');
    } catch {
      continue;
    }
    const room = Math.min(1_800, maxChars - used);
    if (room <= 0) break;
    const body = text.slice(0, room);
    const block = `--- ${entry.path} (${entry.bytes} bytes) ---\n${body}${text.length > room ? '\n… (truncated)' : ''}`;
    parts.push(block);
    used += block.length;
  }
  return parts.join('\n\n');
}

const COPY_SKIP = new Set(['.DS_Store', '__pycache__', '.pytest_cache', 'node_modules', '.venv', '.mypy_cache']);

/** Copy finished work to the path the request promised the person. The agent
 *  still works in its project folder (the project browser and git history use
 *  it), but the result path must contain the real artifact too. */
export function copyToResult(dir: string, resultPath: string): { path: string; files: number } | null {
  const info = pathInfo(resultPath);
  const root = normalize(dir);
  if (normalize(info.path) === root || normalize(info.path).startsWith(root + '/')) return null;

  if (info.kind === 'file') {
    let source = join(dir, info.name);
    if (!existsSync(source) || !statSync(source).isFile()) {
      // The agent often names its output differently from the destination.
      // If the workspace holds exactly one top-level file, that is the
      // deliverable; anything more ambiguous is left for a human to pick.
      const top = readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isFile() && !e.name.startsWith('.'))
        .map((e) => e.name);
      if (top.length !== 1) return null;
      source = join(dir, top[0]);
    }
    mkdirSync(dirname(info.path), { recursive: true });
    rmSync(info.path, { force: true });
    copyFileSync(source, info.path);
    return { path: info.path, files: 1 };
  }

  let files = 0;
  const copyDir = (from: string, to: string) => {
    mkdirSync(to, { recursive: true });
    for (const name of readdirSync(from)) {
      if (COPY_SKIP.has(name)) continue;
      const src = join(from, name);
      const dest = join(to, name);
      const st = statSync(src);
      if (st.isDirectory()) {
        copyDir(src, dest);
      } else if (st.isFile()) {
        mkdirSync(dirname(dest), { recursive: true });
        rmSync(dest, { force: true });
        copyFileSync(src, dest);
        files++;
      }
    }
  };
  copyDir(dir, info.path);
  return { path: info.path, files };
}

/** Resolve `rel` inside `dir`, refusing anything that escapes it. */
function safePath(dir: string, rel: string): string {
  const root = normalize(dir);
  const abs = normalize(join(root, rel || '.'));
  if (abs !== root && !abs.startsWith(root + '/')) throw new Error(`path escapes the workspace: ${rel}`);
  return abs;
}

/** Reveal a file in the OS file manager (Finder on macOS). */
export function reveal(dir: string, rel: string): void {
  const abs = safePath(dir, rel);
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  const args = process.platform === 'darwin' ? ['-R', abs] : [abs];
  execFile(cmd, args, () => {});
}

/** Open a file with the user's default application. */
export function openFile(dir: string, rel: string): void {
  const abs = safePath(dir, rel);
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', abs] : [abs];
  execFile(cmd, args, () => {});
}

/** Short HEAD hash if the directory is a git repo, else "". */
export function gitHash(dir: string): string {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

export interface GitCommitFile {
  path: string;
  additions: number;
  deletions: number;
}

export interface GitCommit {
  hash: string;
  short: string;
  subject: string;
  author: string;
  ts: number;
  files: GitCommitFile[];
  insertions: number;
  deletions: number;
}

/** The repository's recent history, newest first. Empty when it is not a repo
 *  or has no commits yet. */
export function gitLog(dir: string, limit = 30): GitCommit[] {
  try {
    const n = Math.max(1, Math.min(100, Number(limit) || 30));
    const raw = execFileSync(
      'git',
      ['-C', dir, 'log', `-n${n}`, '--date=unix', '--pretty=format:__COMMIT__%H%x1f%h%x1f%an%x1f%at%x1f%s', '--numstat'],
      { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    if (!raw) return [];
    return raw
      .split('__COMMIT__')
      .filter(Boolean)
      .map((block) => {
        const lines = block.split('\n');
        const head = (lines.shift() ?? '').trim();
        const [hash = '', short = '', author = '', ts = '', subject = ''] = head.split('\x1f');
        const files: GitCommitFile[] = [];
        let insertions = 0;
        let deletions = 0;
        for (const line of lines) {
          const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
          if (!m) continue;
          const additions = m[1] === '-' ? 0 : Number(m[1]);
          const removed = m[2] === '-' ? 0 : Number(m[2]);
          files.push({ path: m[3], additions, deletions: removed });
          insertions += additions;
          deletions += removed;
        }
        return { hash, short, subject, author, ts: Number(ts) * 1000, files, insertions, deletions };
      })
      .filter((commit) => commit.hash);
  } catch {
    return [];
  }
}

/** Current branch of a repository, or an empty string. */
export function gitBranch(dir: string): string {
  try {
    return execFileSync('git', ['-C', dir, 'branch', '--show-current'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/** Commit everything in the workspace (initialising a repo on first use). */
export function gitCommit(dir: string, message: string): string {
  try {
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, '.git'))) {
      execFileSync('git', ['-C', dir, 'init', '-q'], { stdio: 'ignore' });
    }
    execFileSync('git', ['-C', dir, 'add', '-A'], { stdio: 'ignore' });
    execFileSync(
      'git',
      ['-C', dir, '-c', 'user.email=ptype@local', '-c', 'user.name=ptype', 'commit', '-q', '-m', message],
      { stdio: 'ignore' },
    );
  } catch {
    /* may be nothing to commit, or git unavailable */
  }
  return gitHash(dir);
}
