import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rootDir } from './workspace';

/**
 * A durable checkpoint for a request run. The worker loop is bounded per
 * invocation; when it reaches the step ceiling (or the app is restarted), the
 * next attempt starts from the tail of this record instead of from scratch.
 *
 * Kept outside the workspace so it never pollutes the person's repository.
 */
export interface Checkpoint {
  todoId: string;
  projectId: string;
  attempt: number;
  step: number;
  summary: string;
  next: string;
  written: string[];
  history: string[];
  ts: number;
}

function dir(): string {
  return join(rootDir(), 'checkpoints');
}

function file(todoId: string): string {
  return join(dir(), `${todoId.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80) || 'run'}.json`);
}

export function saveCheckpoint(cp: Checkpoint): void {
  try {
    mkdirSync(dir(), { recursive: true });
    writeFileSync(file(cp.todoId), `${JSON.stringify(cp, null, 2)}\n`, 'utf8');
  } catch {
    /* a checkpoint is helpful, never required */
  }
}

export function loadCheckpoint(todoId: string): Checkpoint | null {
  try {
    const parsed = JSON.parse(readFileSync(file(todoId), 'utf8')) as Checkpoint;
    if (!parsed || parsed.todoId !== todoId) return null;
    if (Date.now() - (parsed.ts ?? 0) > 7 * 24 * 60 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearCheckpoint(todoId: string): void {
  try {
    rmSync(file(todoId), { force: true });
  } catch {
    /* ignore */
  }
}
