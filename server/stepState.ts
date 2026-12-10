import { homedir } from 'node:os';

/**
 * What the agent knows about itself at every step.
 *
 * A small surface only works if the model can see the whole picture without
 * asking for it: who it is working as, what the person asked for, what it has
 * already done, and what is still open. The ledger is rendered fresh each step
 * from what the runtime actually observed — not from what the model said it
 * did — so the block cannot drift from reality.
 */
export interface StepState {
  /** One sentence: which agent, doing which kind of work. */
  role: string;
  mode?: string;
  workspace?: string;
  /** The person's ask, in their own words. */
  ask?: string;
  step?: number;
  maxSteps?: number;
  /** One line per completed action, oldest first. */
  done?: string[];
  /** The step that just landed, which is where the next one starts. */
  last?: string;
  /** What the plan or the chat's list still wants. */
  open?: string[];
  /** The recorded next step, when the run has one. */
  next?: string;
  /** Files written this turn. */
  wrote?: string[];
  /** A check or test actually ran. */
  verified?: boolean;
  running?: Array<{ command: string; url?: string }>;
}

const trim = (s: string, n = 140) => {
  const line = s.replace(/\s+/g, ' ').trim();
  return line.length > n ? `${line.slice(0, n - 1)}…` : line;
};

const short = (path: string) => {
  const home = homedir();
  return path.startsWith(home) ? `~${path.slice(home.length)}` : path;
};

/** Four to six short lines. Empty parts are left out, so a quiet step stays
 *  quiet instead of growing a heading per absence. */
export function renderState(s: StepState): string {
  const lines: string[] = [];
  const where = [
    s.role,
    s.mode ? `${s.mode} mode` : '',
    s.step ? `step ${s.step}${s.maxSteps ? ` of ${s.maxSteps}` : ''}` : '',
    s.workspace ? `in ${short(s.workspace)}` : '',
  ].filter(Boolean);
  lines.push(`State: ${where.join(', ')}.`);
  if (s.ask) lines.push(`Ask: ${trim(s.ask, 200)}`);

  const done = (s.done ?? []).slice(-8).map((d) => trim(d, 120));
  if (done.length) lines.push(`Done: ${done.join('; ')}`);
  else lines.push('Done: nothing yet.');
  if (s.last && !done.length) lines.push(`Last: ${trim(s.last, 120)}`);

  if (s.next) lines.push(`Next: ${trim(s.next, 200)}`);
  if (s.open?.length) lines.push(`Open: ${s.open.slice(0, 6).map((o) => trim(o, 60)).join('; ')}`);

  const watch: string[] = [];
  if (s.wrote?.length) {
    const files = s.wrote.slice(-6).join(', ');
    watch.push(s.verified ? `${s.wrote.length} file${s.wrote.length === 1 ? '' : 's'} written (${files}) and verified` : `${s.wrote.length} file${s.wrote.length === 1 ? '' : 's'} written (${files}) and nothing has verified them yet`);
  } else if (s.verified) {
    watch.push('verified');
  }
  if (s.running?.length) {
    watch.push(
      `${s.running.length} background command${s.running.length === 1 ? '' : 's'} running: ${s.running
        .map((j) => `${trim(j.command, 60)}${j.url ? ` at ${j.url}` : ''}`)
        .join('; ')}`,
    );
  }
  if (watch.length) lines.push(`Watch: ${watch.join('. ')}.`);
  return lines.join('\n');
}
