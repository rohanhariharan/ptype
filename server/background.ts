/**
 * Background shell commands. `run` waits for a command to finish, which is
 * wrong for anything that does not finish: a dev server, a watcher, a long
 * build. Those start detached, keep a log, and can be read or stopped later —
 * including after the turn that started them has ended.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export type JobStatus = 'running' | 'done' | 'failed' | 'stopped';

export interface Job {
  id: string;
  command: string;
  cwd: string;
  pid: number | null;
  status: JobStatus;
  startedAt: number;
  endedAt: number | null;
  exitCode: number | null;
  logPath: string;
  url?: string;
}

const MAX_LOG = 40_000;
const jobs = new Map<string, { job: Job; log: string; proc?: ChildProcess }>();

function logDir(): string {
  return process.env.PTYPE_JOBS_DIR?.trim() || join(homedir(), '.config', 'ptype', 'jobs');
}

function snapshot(entry: { job: Job }): Job {
  return { ...entry.job };
}

/** A localhost URL the command printed, so the agent can open it. */
function findUrl(text: string): string | undefined {
  const match = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?(?:\/\S*)?/i.exec(text);
  return match?.[0]?.replace('0.0.0.0', 'localhost');
}

export function startJob(command: string, cwd: string): Job {
  const id = `job_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`;
  const dir = logDir();
  const logPath = join(dir, `${id}.log`);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(logPath, `$ ${command}\n(cwd: ${cwd})\n\n`, 'utf8');
  } catch {
    /* the log is a convenience; the job still runs */
  }

  const job: Job = {
    id,
    command,
    cwd,
    pid: null,
    status: 'running',
    startedAt: Date.now(),
    endedAt: null,
    exitCode: null,
    logPath,
  };
  const entry = { job, log: '', proc: undefined as ChildProcess | undefined };
  jobs.set(id, entry);

  try {
    const proc = spawn('sh', ['-c', command], {
      cwd,
      // Its own process group, so stopping it stops whatever it spawned.
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PATH: [
          join(homedir(), '.local', 'bin'),
          '/opt/homebrew/bin',
          '/usr/local/bin',
          '/usr/bin',
          '/bin',
          '/usr/sbin',
          '/sbin',
        ].join(':'),
        FORCE_COLOR: '1',
      },
    });
    entry.proc = proc;
    job.pid = proc.pid ?? null;

    const append = (chunk: Buffer) => {
      entry.log = `${entry.log}${chunk.toString('utf8')}`.slice(-MAX_LOG);
      if (!job.url) job.url = findUrl(entry.log);
      try {
        writeFileSync(logPath, `${entry.log}`, 'utf8');
      } catch {
        /* best effort */
      }
    };
    proc.stdout?.on('data', append);
    proc.stderr?.on('data', append);

    proc.on('error', (err) => {
      job.status = 'failed';
      job.endedAt = Date.now();
      entry.log += `\n${err.message}\n`;
    });
    proc.on('exit', (code, signal) => {
      if (job.status === 'running') job.status = code === 0 ? 'done' : 'failed';
      job.endedAt = Date.now();
      job.exitCode = code;
      if (signal) entry.log += `\n(stopped by ${signal})\n`;
    });
  } catch (err) {
    job.status = 'failed';
    job.endedAt = Date.now();
    entry.log += `${(err as Error).message}\n`;
  }
  return snapshot(entry);
}

export function listJobs(): Job[] {
  return [...jobs.values()].map(snapshot);
}

export function jobById(id: string): Job | undefined {
  const entry = jobs.get(id);
  return entry ? snapshot(entry) : undefined;
}

export function jobOutput(id: string, lines = 120): string {
  const entry = jobs.get(id);
  if (!entry) return `no job with id ${id}`;
  const tail = entry.log.split('\n').filter(Boolean).slice(-lines).join('\n');
  const head = `$${entry.job.command}\n(status: ${entry.job.status}${entry.job.exitCode !== null ? `, exit ${entry.job.exitCode}` : ''}${entry.job.url ? `, url ${entry.job.url}` : ''})\n\n`;
  return `${head}${tail || '(no output yet)'}`;
}

export function stopJob(id: string): boolean {
  const entry = jobs.get(id);
  if (!entry || !entry.proc || entry.job.status !== 'running') return false;
  try {
    // The child leads its own group; kill the group so npm/node children go too.
    if (entry.job.pid) process.kill(-entry.job.pid, 'SIGTERM');
    else entry.proc.kill('SIGTERM');
  } catch {
    try {
      entry.proc.kill('SIGTERM');
    } catch {
      /* already gone */
    }
  }
  entry.job.status = 'stopped';
  entry.job.endedAt = Date.now();
  return true;
}

/** Engine shutdown: nothing should outlive the app. */
export function stopAllJobs(): void {
  for (const entry of jobs.values()) {
    if (entry.job.status === 'running') stopJob(entry.job.id);
  }
}
