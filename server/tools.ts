import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, normalize, relative } from 'node:path';
import { runShell } from './shell';

/**
 * Real tools. File writes/reads are still confined to the project workspace;
 * `run` is a full shell in the workspace (package managers, git, pipes and
 * builds all work), guarded only against irreversible system commands.
 */

export interface ToolResult {
  ok: boolean;
  output: string;
}

function resolveIn(dir: string, rel: string): string {
  // An absolute path stays absolute. Joining it used to nest it inside the
  // project (…/project/Users/me/Documents/x), which quietly made a second copy.
  const target = isAbsolute(rel) ? normalize(rel) : normalize(join(dir, rel || '.'));
  const root = normalize(dir);
  if (target !== root && !target.startsWith(root + '/')) {
    throw new Error(`path is outside the project: ${rel} (project root is ${root}; use a relative path)`);
  }
  return target;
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

/** Run a full shell command in the workspace. */
export function run(dir: string, cmd: string, timeoutMs = 120_000): ToolResult {
  mkdirSync(dir, { recursive: true });
  const result = runShell(dir, cmd, timeoutMs);
  return { ok: result.ok, output: result.output };
}

/** Kept for callers that hand over a chain; the shell now owns `&&`. */
export function runSequence(dir: string, cmd: string, timeoutMs = 120_000): ToolResult {
  return run(dir, cmd, timeoutMs);
}
