import type { Store } from './store';
import { toolStream } from './actions';

/** Background chats running right now: job id → an abort flag. */
const live = new Map<string, { aborted: boolean }>();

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
  const job = store.createJob(prompt);
  void run(store, job.id, prompt, opts);
  return job.id;
}

export function stopJob(store: Store, id: string): void {
  const flag = live.get(id);
  if (flag) flag.aborted = true;
  else store.setJobStatus(id, 'stopped');
}

async function run(
  store: Store,
  id: string,
  prompt: string,
  opts: { system?: string; automode?: boolean },
): Promise<void> {
  const flag = { aborted: false };
  live.set(id, flag);
  store.setJobStatus(id, 'running');
  store.addJobMessage(id, 'user', prompt);

  let buf = '';
  let errored = false;
  const flush = () => {
    const text = buf.trim();
    if (text) store.addJobMessage(id, 'pip', text);
    buf = '';
  };

  try {
    for await (const ev of toolStream(store, { prompt, system: opts.system, automode: opts.automode ?? true })) {
      if (flag.aborted) break;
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
    store.setJobStatus(id, flag.aborted ? 'stopped' : errored ? 'error' : 'done');
  } catch (e) {
    flush();
    store.addJobMessage(id, 'tool', `error: ${(e as Error).message}`);
    store.setJobStatus(id, 'error');
  } finally {
    live.delete(id);
  }
}
