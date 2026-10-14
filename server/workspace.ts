import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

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
