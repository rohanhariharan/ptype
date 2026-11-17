/**
 * Tool output can be enormous — a test log, a diff, a directory tree. The model
 * needs the shape of it, not all of it, but it does need a way back to the rest
 * when the shape is not enough. So: keep a head and a tail in the conversation,
 * write the whole thing to disk, and say where it is.
 */
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const MAX_LINES = 2000;
export const MAX_BYTES = 50 * 1024;
const HEAD_BYTES = 36 * 1024;
const TAIL_BYTES = 6 * 1024;
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function truncationDir(): string {
  return process.env.PTYPE_TOOL_OUTPUT?.trim() || join(homedir(), '.config', 'ptype', 'tool-output');
}

/** Drop anything older than a week; called on write, never on read. */
function prune(dir: string): void {
  try {
    const cutoff = Date.now() - RETENTION_MS;
    for (const name of readdirSync(dir)) {
      if (!name.startsWith('tool_')) continue;
      const file = join(dir, name);
      try {
        if (statSync(file).mtimeMs < cutoff) rmSync(file, { force: true });
      } catch {
        /* a file that vanished is already gone */
      }
    }
  } catch {
    /* no directory yet */
  }
}

function save(text: string): string | null {
  const dir = truncationDir();
  try {
    mkdirSync(dir, { recursive: true });
    prune(dir);
    const name = `tool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}.txt`;
    const file = join(dir, name);
    writeFileSync(file, text, 'utf8');
    return file;
  } catch {
    return null;
  }
}

/**
 * Keep small results whole. For big ones, keep the first and last slice, save
 * everything, and hand back the path so the model can read it with read_file.
 */
export function truncateOutput(text: string): string {
  const value = String(text ?? '');
  const lines = value.split('\n');
  const big = lines.length > MAX_LINES || Buffer.byteLength(value, 'utf8') > MAX_BYTES;
  if (!big) return value;

  const file = save(value);
  const head = value.slice(0, HEAD_BYTES);
  const tail = value.slice(-TAIL_BYTES);
  const headLines = head.split('\n').length;
  const tailLines = tail.split('\n').length;
  const hidden = Math.max(0, lines.length - headLines - tailLines);

  if (!file) {
    // No disk to fall back on: say so plainly rather than pretending.
    return `${head}\n\n… (${hidden} more lines, and nowhere to save them)\n\n${tail}`;
  }
  return `${head}\n\n… (${hidden} lines elided; the whole output is at ${file} — read it with read_file)\n\n${tail}`;
}
