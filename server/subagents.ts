import { randomUUID } from 'node:crypto';
import { toolStream } from './actions';
import type { Store } from './store';

/** Agents the model starts alongside its own work. Each one is a normal chat
 *  turn in the background: it gets its own context, its own tools, and returns
 *  a summary. Nothing is shared but the project. */

export type AgentStatus = 'running' | 'done' | 'error';

export interface SubagentView {
  id: string;
  name: string;
  task: string;
  status: AgentStatus;
  /** One of the palette entries, stable for the agent's life. */
  colour: string;
  /** Index into the shape set; two agents never share one while both are live. */
  shape: number;
  startedAt: number;
  endedAt?: number;
  /** The step it is on, so the sidebar can say what it is doing. */
  action?: string;
  summary?: string;
}

const COLOURS = ['#a6e8ff', '#b7f0c8', '#ffe2a0', '#ffb59e', '#c3b8ff', '#ff9ec4', '#9ef0d8', '#f0c8a0'];
const SHAPES = 8;

interface Entry {
  view: SubagentView;
  done: Promise<void>;
}

const agents = new Map<string, Entry>();
let counter = 0;

export function list(): SubagentView[] {
  return [...agents.values()]
    .map((entry) => entry.view)
    .sort((a, b) => (a.status === 'running' ? 0 : 1) - (b.status === 'running' ? 0 : 1) || b.startedAt - a.startedAt);
}

export function get(id: string): SubagentView | undefined {
  return agents.get(id)?.view;
}

export function clearFinished(): void {
  for (const [id, entry] of agents) if (entry.view.status !== 'running') agents.delete(id);
}

/** Start a child. Returns immediately; the work happens in the background. */
export function spawn(
  store: Store,
  opts: { task: string; projectId?: string; name?: string },
): SubagentView {
  const task = opts.task.trim();
  if (!task) throw new Error('spawn_agent needs a task');
  const running = [...agents.values()].filter((entry) => entry.view.status === 'running').length;
  if (running >= 4) throw new Error('four agents are already working — wait for one before starting another');
  // Keep the list short: finished agents age out once there are a dozen.
  if (agents.size >= 12) clearFinished();
  for (const entry of [...agents.values()]) {
    if (agents.size <= 8) break;
    if (entry.view.status !== 'running') agents.delete(entry.view.id);
  }

  counter += 1;
  const id = randomUUID();
  const view: SubagentView = {
    id,
    name: (opts.name ?? '').trim() || `agent ${counter}`,
    task: task.slice(0, 400),
    status: 'running',
    colour: COLOURS[(counter - 1) % COLOURS.length],
    shape: (counter - 1) % SHAPES,
    startedAt: Date.now(),
  };

  let summary = '';
  const done = (async () => {
    try {
      for await (const event of toolStream(store, {
        prompt: task,
        automode: true,
        interactive: false,
        thinking: 2,
        projectId: opts.projectId,
      })) {
        if (event.action?.label) view.action = event.action.label;
        if (event.token) summary += event.token;
        if (event.error) throw new Error(event.error);
      }
      view.status = 'done';
      view.summary = summary.trim().slice(0, 2000) || 'finished with nothing to report';
    } catch (err) {
      view.status = 'error';
      view.summary = err instanceof Error ? err.message : String(err);
    } finally {
      view.endedAt = Date.now();
      view.action = view.status === 'running' ? view.action : undefined;
    }
  })();

  agents.set(id, { view, done });
  return view;
}

/** Block until the named agents (or all running ones) finish. */
export async function wait(
  ids: string[] | undefined,
  timeoutMs = 600_000,
): Promise<Array<{ id: string; name: string; status: AgentStatus; summary: string }>> {
  const targets = (ids?.length ? ids.map((id) => agents.get(id)).filter(Boolean) : [...agents.values()]) as Entry[];
  if (!targets.length) return [];
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, Math.max(1_000, timeoutMs)));
  await Promise.race([Promise.all(targets.map((entry) => entry.done)), timeout]);
  return targets.map((entry) => ({
    id: entry.view.id,
    name: entry.view.name,
    status: entry.view.status,
    summary: entry.view.summary ?? (entry.view.status === 'running' ? 'still working' : ''),
  }));
}
