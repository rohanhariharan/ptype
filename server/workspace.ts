import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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

export function projectDir(projectTitle: string): string {
  return join(rootDir(), projectSlug(projectTitle));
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
