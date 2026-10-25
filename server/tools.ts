import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';

/**
 * Real tools, confined to the project workspace. The agent can write/read real
 * files and run a set of allowlisted commands. No command outside the allowlist,
 * no path that escapes the workspace, every command time-boxed.
 */
export const ALLOWED = new Set([
  'node', 'python3', 'python', 'pwd', 'ls', 'cat', 'head', 'tail', 'wc',
  'grep', 'echo', 'mkdir', 'touch', 'git', 'sort', 'uniq', 'find', 'printf', 'sed', 'awk', 'true',
]);

export interface ToolResult {
  ok: boolean;
  output: string;
}

function resolveIn(dir: string, rel: string): string {
  const p = normalize(join(dir, rel || '.'));
  const root = normalize(dir);
  if (p !== root && !p.startsWith(root + '/')) throw new Error(`path escapes workspace: ${rel}`);
  return p;
}

function rel(dir: string, abs: string): string {
  return relative(dir, abs) || '.';
}

export function writeFile(dir: string, path: string, content: string): ToolResult {
  try {
    const p = resolveIn(dir, path);
    let text = content ?? '';
    // Some models emit a Python module docstring with two opening quotes
    // (""Text..."""), which is a syntax error. Only when the whole file is
    // clearly that shape: the leading pair is followed by text and the file
    // closes with a normal triple quote.
    if (p.endsWith('.py') && /^""[^"]/.test(text) && text.slice(0, 500).includes('"""')) {
      text = `"""${text.slice(2)}`;
    }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text, 'utf8');
    return { ok: true, output: `wrote ${rel(dir, p)} (${Buffer.byteLength(text, 'utf8')} bytes)` };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

export function readFile(dir: string, path: string): ToolResult {
  try {
    return { ok: true, output: readFileSync(resolveIn(dir, path), 'utf8').slice(0, 4000) };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

/** Full file text, or "" if it doesn't exist — for computing a write's diff. */
export function readFull(dir: string, path: string): string {
  try {
    return readFileSync(resolveIn(dir, path), 'utf8');
  } catch {
    return '';
  }
}

export function listDir(dir: string, path = '.'): ToolResult {
  try {
    const entries = readdirSync(resolveIn(dir, path)).filter((e) => e !== '.git');
    return { ok: true, output: entries.join('\n') || '(empty)' };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

export function fileCount(dir: string): number {
  try {
    return readdirSync(dir).filter((e) => e !== '.git').length;
  } catch {
    return 0;
  }
}

export function isFile(dir: string, path: string): boolean {
  try {
    return statSync(resolveIn(dir, path)).isFile();
  } catch {
    return false;
  }
}

/** Run an allowlisted command in the workspace. */
export function run(dir: string, cmd: string): ToolResult {
  if (/[|&;]|\$\(|(^|\s)[<>]/.test(cmd)) {
    return {
      ok: false,
      output: 'run executes one program and its arguments — no &&, |, ;, redirection, $(...) or globs. Use list_dir/read_file; use python3 -m pytest -q for checks.',
    };
  }
  const parts = cmd.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { ok: false, output: 'empty command' };
  const bin = parts[0];
  if (!ALLOWED.has(bin)) return { ok: false, output: `command not allowed: ${bin}` };
  if (parts.some((a) => a.includes('..') || a.startsWith('/'))) {
    return { ok: false, output: 'absolute paths and ".." are not allowed' };
  }
  mkdirSync(dir, { recursive: true });
  const res = spawnSync(bin, parts.slice(1), {
    cwd: dir,
    timeout: 20_000,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024,
    env: { PATH: process.env.PATH ?? '', HOME: dir, LANG: process.env.LANG ?? 'en_US.UTF-8' },
  });
  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`.trim().slice(0, 4000);
  if (res.error) return { ok: false, output: `${res.error.message}\n${out}` };
  return { ok: (res.status ?? 1) === 0, output: out || `(exit ${res.status})` };
}

/** A small, explicit `&&` chain. Models often write "compile && test" as one
 *  command; running the allowed pieces in order is safer than rejecting the
 *  whole verification step and burning an attempt. */
export function runSequence(dir: string, cmd: string): ToolResult {
  const parts = cmd.split(/\s*&&\s*/).filter(Boolean);
  if (parts.length <= 1) return run(dir, cmd);
  const outputs: string[] = [];
  for (const part of parts) {
    const r = run(dir, part);
    outputs.push(`$ ${part}\n${r.output}`);
    if (!r.ok) return { ok: false, output: outputs.join('\n\n') };
  }
  return { ok: true, output: outputs.join('\n\n') };
}
