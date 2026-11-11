import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import type { ChangeRecord } from '../os';

export interface RewindEntry {
  path: string;
  before: string;
  after: string;
  beforeExists: boolean;
}

export interface RewindResult {
  ok: boolean;
  restored: string[];
  deleted: string[];
  skipped: string[];
  errors: string[];
  entries: RewindEntry[];
}

function inside(root: string, path: string): boolean {
  const abs = resolve(root, path);
  const base = resolve(root);
  return abs === base || abs.startsWith(base + sep);
}

/**
 * Apply changes newest-first. Each entry restores the file to the state before
 * that write. For a file with several writes, the oldest `before` wins, which
 * is exactly the state before the chosen point.
 */
export function applyRewind(root: string, changes: ChangeRecord[]): RewindResult {
  const result: RewindResult = { ok: true, restored: [], deleted: [], skipped: [], errors: [], entries: [] };
  for (const change of changes) {
    if (change.truncated) {
      result.skipped.push(`${change.path} (too large to rewind)`);
      continue;
    }
    if (!inside(root, change.path)) {
      result.skipped.push(`${change.path} (outside the workspace)`);
      continue;
    }
    const abs = resolve(root, change.path);
    const exists = existsSync(abs);
    const current = exists ? readFileSync(abs, 'utf8') : '';

    if (change.before_exists) {
      if (exists && current === change.before) {
        result.skipped.push(`${change.path} (already at this state)`);
        continue;
      }
      try {
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, change.before, 'utf8');
        result.restored.push(change.path);
        result.entries.push({ path: change.path, before: current, after: change.before, beforeExists: exists });
      } catch (err) {
        result.ok = false;
        result.errors.push(`${change.path}: ${(err as Error).message}`);
      }
      continue;
    }

    // The write created the file; undoing it removes the file.
    if (!exists) {
      result.skipped.push(`${change.path} (already removed)`);
      continue;
    }
    try {
      rmSync(abs);
      result.deleted.push(change.path);
      result.entries.push({ path: change.path, before: current, after: '', beforeExists: true });
    } catch (err) {
      result.ok = false;
      result.errors.push(`${change.path}: ${(err as Error).message}`);
    }
  }
  return result;
}
