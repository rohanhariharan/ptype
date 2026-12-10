import type { Store } from './store';
import { toolStream } from './actions';
import * as control from './control';

/** Background chats running right now: job id → the controller that stops it. */
const live = new Map<string, AbortController>();

export function isRunning(id: string): boolean {
  return live.has(id);
}

/** Start a chat detached: it runs to completion on the engine, writing its turns
 *  to the ledger so any surface can watch it. Returns the job id. */
export function startJob(
  store: Store,
  prompt: string,
  opts: { system?: string; automode?: boolean } = {},
): string {
  if (control.isPaused()) throw new Error('proto Engine is paused — resume control to start new work');
  const job = store.createJob(prompt);
  void run(store, job.id, prompt, opts);
  return job.id;
}

export function stopJob(store: Store, id: string): void {
  const controller = live.get(id);
  if (controller) controller.abort();
  else store.setJobStatus(id, 'stopped');
}

/** Stop every detached chat. Queued jobs that have not started are marked
 *  stopped immediately; live jobs are aborted (including their model calls). */
export function stopAll(store: Store): number {
  let stopped = 0;
  for (const controller of live.values()) {
    controller.abort();
    stopped++;
  }
  for (const job of store.jobs()) {
    if (job.status !== 'queued' && job.status !== 'running') continue;
    if (live.has(job.id)) continue;
    store.setJobStatus(job.id, 'stopped');
    stopped++;
  }
  return stopped;
}

async function run(
  store: Store,
  id: string,
  prompt: string,
  opts: { system?: string; automode?: boolean },
): Promise<void> {
  const controller = new AbortController();
  live.set(id, controller);
  store.setJobStatus(id, 'running');
  store.addJobMessage(id, 'user', prompt);

  let buf = '';
  let errored = false;
  let stopped = false;
  const flush = () => {
    const text = buf.trim();
    if (text) store.addJobMessage(id, 'pip', text);
    buf = '';
  };

  try {
    for await (const ev of toolStream(store, {
      prompt,
      system: opts.system,
      automode: opts.automode ?? true,
      signal: controller.signal,
    })) {
      if (controller.signal.aborted) {
        stopped = true;
        break;
      }
      if (ev.stopped) {
        stopped = true;
        break;
      }
      if (ev.token) {
        buf += ev.token;
        continue;
      }
      flush();
      if (ev.error) {
        errored = true;
        store.addJobMessage(id, 'tool', `error: ${ev.error}`);
      } else if (ev.action) store.addJobMessage(id, 'tool', ev.action.label, { tool: ev.action.name });
      else if (ev.card) store.addJobMessage(id, 'card', ev.card.title);
      else if (ev.diff)
        store.addJobMessage(id, 'diff', ev.diff.path, {
          path: ev.diff.path,
          before: ev.diff.before,
          after: ev.diff.after,
        });
    }
    flush();
    store.setJobStatus(id, stopped || controller.signal.aborted ? 'stopped' : errored ? 'error' : 'done');
  } catch (e) {
    flush();
    if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) {
      store.setJobStatus(id, 'stopped');
    } else {
      store.addJobMessage(id, 'tool', `error: ${(e as Error).message}`);
      store.setJobStatus(id, 'error');
    }
  } finally {
    live.delete(id);
  }
}
