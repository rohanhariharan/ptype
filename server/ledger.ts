import { EventEmitter } from 'node:events';
import type { Project } from '../os';

/**
 * Interlink — the coordination semantics over the ledger. A task's Interlink
 * state is a projection: `blocked → ready → running → done | flagged`. A task is
 * `ready` iff every id in its `depends_on` is `done`; finishing a task releases
 * its dependents. The event stream here backs `task.await`.
 */
export type TaskState = 'blocked' | 'ready' | 'running' | 'done' | 'flagged';

type Todo = Project['todos'][number];

export function taskState(t: Todo, byId: Map<string, Todo>): TaskState {
  if (t.state === 'done') return 'done';
  if (t.state === 'overdue') return 'flagged';
  const deps = t.depends_on ?? [];
  const ready = deps.every((d) => byId.get(d)?.state === 'done');
  if (!ready) return 'blocked';
  return t.owner ? 'running' : 'ready';
}

/** In-process task-event stream (task.ready / task.finished / task.flagged …). */
export const taskEvents = new EventEmitter();
taskEvents.setMaxListeners(0);

export type TaskEventKind = 'task.created' | 'task.ready' | 'task.claimed' | 'task.finished' | 'task.flagged';
export interface TaskEvent {
  kind: TaskEventKind;
  task_id: string;
}

export function announce(e: TaskEvent): void {
  taskEvents.emit('task', e);
}

/** In-process message stream — backs `message.await`. */
export const messageEvents = new EventEmitter();
messageEvents.setMaxListeners(0);

export interface AgentMessageEvent {
  id: number;
  from: string;
  to: string | null;
}

export function announceMessage(e: AgentMessageEvent): void {
  messageEvents.emit('msg', e);
}

/** Block until a message arrives for `agent` (direct or broadcast), or time out. */
export function awaitMessage(
  agent: string,
  opts: { from?: string; timeoutMs?: number } = {},
): Promise<{ id: number; from: string } | { timeout: true }> {
  const { from, timeoutMs = 120_000 } = opts;
  return new Promise((resolve) => {
    function finish(v: { id: number; from: string } | { timeout: true }) {
      messageEvents.off('msg', onMsg);
      clearTimeout(timer);
      resolve(v);
    }
    function onMsg(e: AgentMessageEvent) {
      const toMe = e.to === null || e.to === agent;
      const fromOk = !from || e.from === from;
      if (toMe && fromOk && e.from !== agent) finish({ id: e.id, from: e.from });
    }
    const timer = setTimeout(() => finish({ timeout: true }), Math.max(0, timeoutMs));
    messageEvents.on('msg', onMsg);
  });
}

export interface AwaitResult {
  task_id: string;
  kind: TaskEventKind;
}

/** Resolve on the next ready/finished/flagged event for this task, or time out. */
export function awaitTask(taskId: string, timeoutMs = 120_000): Promise<AwaitResult | { timeout: true }> {
  return new Promise((resolve) => {
    function finish(v: AwaitResult | { timeout: true }) {
      taskEvents.off('task', onTask);
      clearTimeout(timer);
      resolve(v);
    }
    function onTask(e: TaskEvent) {
      if (e.task_id === taskId && (e.kind === 'task.ready' || e.kind === 'task.finished' || e.kind === 'task.flagged')) {
        finish(e);
      }
    }
    const timer = setTimeout(() => finish({ timeout: true }), Math.max(0, timeoutMs));
    taskEvents.on('task', onTask);
  });
}
