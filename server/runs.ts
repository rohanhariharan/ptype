import type { Store } from './store';
import type { Thread } from '../os';
import { runTodo, type EmitEvent } from './agent';
import * as control from './control';
import { notifyConnectors } from './connectors';

export type RunStatus = 'queued' | 'running' | 'done' | 'error' | 'stopped';

export interface RunView {
  id: string;
  todo_id: string;
  project_id: string;
  title: string;
  status: RunStatus;
  started_at: number;
  updated_at: number;
  stop_requested: boolean;
  error?: string;
}

interface RunRecord extends RunView {
  controller: AbortController;
}

const runs = new Map<string, RunRecord>();
let seq = 0;

function view(record: RunRecord): RunView {
  const { controller: _controller, ...rest } = record;
  return rest;
}

function prune(): void {
  if (runs.size <= 40) return;
  for (const [id, run] of runs) {
    if (runs.size <= 40) break;
    if (run.status === 'running' || run.status === 'queued') continue;
    runs.delete(id);
  }
}

export function list(): RunView[] {
  return [...runs.values()]
    .map(view)
    .sort((a, b) => b.started_at - a.started_at);
}

export function get(id: string): RunView | undefined {
  const record = runs.get(id);
  return record ? view(record) : undefined;
}

export function active(): RunView[] {
  return list().filter((run) => run.status === 'running' || run.status === 'queued');
}

/** Start one task run and return its control record immediately. The caller can
 *  await `done` for the old blocking behaviour, or leave it detached and watch
 *  the run through the control API. */
export function startRun(
  store: Store,
  todoId: string,
  opts: {
    model?: string;
    persona?: string;
    provider?: string;
    emit?: (ev: EmitEvent) => void;
  } = {},
): { run: RunView; done: Promise<Thread | undefined> } {
  const found = store.todo(todoId);
  if (!found) throw new Error('task not found');
  if (!found.todo.result_path?.trim()) throw new Error('result_path required before running this request');
  if (control.isPaused()) throw new Error('proto Engine is paused — resume control to start new work');

  const id = `run_${Date.now().toString(36)}_${(seq++).toString(36)}`;
  const now = Date.now();
  const record: RunRecord = {
    id,
    todo_id: todoId,
    project_id: found.project.id,
    title: found.todo.title,
    status: 'queued',
    started_at: now,
    updated_at: now,
    stop_requested: false,
    controller: new AbortController(),
  };
  runs.set(id, record);
  store.addEvent({
    kind: 'run',
    title: `queued “${found.todo.title}”`,
    detail: id,
    project_id: found.project.id,
    todo_id: todoId,
  });

  const done = (async (): Promise<Thread | undefined> => {
    record.status = 'running';
    record.updated_at = Date.now();
    try {
      const thread = await runTodo(store, todoId, {
        model: opts.model,
        persona: opts.persona,
        provider: opts.provider,
        emit: opts.emit,
        signal: record.controller.signal,
      });
      const passed = store.todo(todoId)?.todo.state === 'done';
      record.status = record.controller.signal.aborted ? 'stopped' : passed ? 'done' : 'error';
      if (!passed && record.status === 'error') {
        record.error = thread?.messages.at(-1)?.text ?? 'task did not pass';
        store.addEvent({
          kind: 'flag',
          title: `run flagged on “${found.todo.title}”`,
          detail: record.error,
          project_id: found.project.id,
          todo_id: todoId,
        });
      }
      record.updated_at = Date.now();
      prune();
      return thread;
    } catch (e) {
      record.status = record.controller.signal.aborted ? 'stopped' : 'error';
      record.error = e instanceof Error ? e.message : String(e);
      record.updated_at = Date.now();
      if (record.status === 'error') {
        store.addEvent({
          kind: 'flag',
          title: `run failed on “${found.todo.title}”`,
          detail: record.error,
          project_id: found.project.id,
          todo_id: todoId,
        });
      }
      return undefined;
    } finally {
      if (record.status === 'done' || record.status === 'error') {
        const text =
          record.status === 'done'
            ? `Finished ${found.project.title}: ${found.todo.title}`
            : `Failed ${found.project.title}: ${found.todo.title}${record.error ? `\n${record.error}` : ''}`;
        void notifyConnectors(store, record.status === 'done' ? 'run_done' : 'run_error', text).catch(() => {
          /* connector failures never change the run result */
        });
      }
    }
  })();

  return { run: view(record), done };
}

export function stop(id: string): RunView | undefined {
  const record = runs.get(id);
  if (!record) return undefined;
  if (record.status === 'running' || record.status === 'queued') {
    record.stop_requested = true;
    record.controller.abort();
    record.updated_at = Date.now();
  }
  return view(record);
}

export function stopAll(): number {
  let stopped = 0;
  for (const record of runs.values()) {
    if (record.status === 'running' || record.status === 'queued') {
      record.stop_requested = true;
      record.controller.abort();
      record.updated_at = Date.now();
      stopped++;
    }
  }
  return stopped;
}
