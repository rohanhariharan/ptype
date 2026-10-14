import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

/**
 * A contained scratch pad for the agent's tools. Real filesystem writes and
 * real (allowlisted) commands, but confined to one directory with no network
 * tools. This is the "sandboxed dry-run" the agent runs against.
 */
export const SANDBOX_ROOT = process.env.PTYPE_SANDBOX ?? join(tmpdir(), 'ptype-sandbox');

/** Only these programs may run, and only from inside the sandbox. */
const ALLOWED = new Set(['ls', 'cat', 'wc', 'echo', 'mkdir', 'pwd', 'head', 'tail']);

function safePath(name: string): string {
  return join(SANDBOX_ROOT, basename(name));
}

export function write(name: string, content: string): number {
  mkdirSync(SANDBOX_ROOT, { recursive: true });
  const path = safePath(name);
  writeFileSync(path, content, 'utf8');
  return Buffer.byteLength(content, 'utf8');
}

export function read(name: string): { bytes: number; text: string } {
  const path = safePath(name);
  const text = readFileSync(path, 'utf8');
  return { bytes: Buffer.byteLength(text, 'utf8'), text };
}

export function exists(name: string): boolean {
  try {
    return statSync(safePath(name)).isFile();
  } catch {
    return false;
  }
}

export function shell(args: string[]): { code: number; out: string } {
  const [cmd, ...rest] = args;
  if (!ALLOWED.has(cmd)) throw new Error(`command not allowed: ${cmd}`);
  mkdirSync(SANDBOX_ROOT, { recursive: true });
  try {
    const out = execFileSync(cmd, rest, { cwd: SANDBOX_ROOT, timeout: 3000, encoding: 'utf8' });
    return { code: 0, out: out.trim() };
  } catch (err) {
    const e = err as { status?: number; stdout?: string };
    return { code: e.status ?? 1, out: (e.stdout ?? '').trim() };
  }
}

/** The tester: does the work product exist and hold content? */
export function test(name: string): { pass: boolean; detail: string } {
  try {
    const { bytes } = read(name);
    if (bytes === 0) return { pass: false, detail: `${name} is empty` };
    return { pass: true, detail: `${name} is ${bytes} bytes` };
  } catch {
    return { pass: false, detail: `${name} missing` };
  }
}
