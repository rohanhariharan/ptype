import { spawn, type ChildProcess } from 'node:child_process';
import { createConnection } from 'node:net';
import type { Store } from './store';
import { projectDir } from './workspace';

/**
 * Background dev servers. The shell tool is synchronous, so `npm run dev`
 * would simply block until its timeout. This module owns a detached process,
 * captures its log, finds the localhost URL it prints, and exposes stop and
 * restart. The person (and the agent) then open that URL as a browser surface.
 */

export type ServeStatus = 'starting' | 'running' | 'stopped' | 'failed';

export interface DevServer {
  id: string;
  projectId: string;
  command: string;
  cwd: string;
  pid: number | null;
  status: ServeStatus;
  port: number | null;
  url: string;
  label: string;
  startedAt: number;
  endedAt: number | null;
  logs: string;
  error?: string;
}

interface Internal extends DevServer {
  proc?: ChildProcess;
}

const servers = new Map<string, Internal>();
const MAX_LOG = 16_000;
const LOG_LINES = 240;

function record(entry: Internal): DevServer {
  const { proc: _proc, ...rest } = entry;
  return { ...rest };
}

function appendLog(entry: Internal, chunk: string): void {
  entry.logs = `${entry.logs}${chunk}`;
  if (entry.logs.length > MAX_LOG) entry.logs = entry.logs.slice(-MAX_LOG);
  const lines = entry.logs.split('\n');
  if (lines.length > LOG_LINES) entry.logs = lines.slice(-LOG_LINES).join('\n');

  if (!entry.url) {
    const m = /(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::\]):(\d{2,5})/i.exec(entry.logs);
    const p = m ? Number(m[1]) : 0;
    if (p >= 1 && p <= 65_535) {
      entry.port = p;
      entry.url = `http://localhost:${p}`;
    }
  }
  if (!entry.url) {
    const m = /(?:listening|running|started)\s+(?:on\s+)?(?:port\s+)?(\d{2,5})/i.exec(entry.logs);
    const p = m ? Number(m[1]) : 0;
    if (p >= 1 && p <= 65_535 && p >= 1024) {
      entry.port = p;
      entry.url = `http://localhost:${p}`;
    }
  }
}

function portOpen(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    const done = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(500);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function shellFor(command: string): { file: string; args: string[] } {
  if (process.platform === 'win32') return { file: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', command] };
  return { file: process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/sh'), args: ['-lc', command] };
}

export function listServers(): DevServer[] {
  return [...servers.values()].map(record);
}

export function getServer(projectId: string): DevServer | undefined {
  const entry = servers.get(projectId);
  return entry ? record(entry) : undefined;
}

function kill(entry: Internal): void {
  const pid = entry.proc?.pid ?? entry.pid;
  if (!pid) return;
  try {
    if (process.platform !== 'win32') process.kill(-pid, 'SIGTERM');
    else entry.proc?.kill();
  } catch {
    try {
      entry.proc?.kill('SIGTERM');
    } catch {
      /* already gone */
    }
  }
  setTimeout(() => {
    try {
      if (process.platform !== 'win32') process.kill(-pid, 'SIGKILL');
      else entry.proc?.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }, 2_000).unref?.();
}

export function stopServer(projectId: string): DevServer | undefined {
  const entry = servers.get(projectId);
  if (!entry) return undefined;
  kill(entry);
  entry.status = 'stopped';
  entry.endedAt = Date.now();
  entry.port = null;
  entry.url = '';
  return record(entry);
}

export function stopAll(): void {
  for (const [id] of servers) stopServer(id);
}

export interface StartServeOptions {
  command?: string;
  port?: number;
  label?: string;
  /** Time to wait for a printed localhost URL before returning. */
  waitMs?: number;
}

export async function startServer(
  store: Store,
  projectId: string,
  opts: StartServeOptions = {},
): Promise<DevServer> {
  const project = store.project(projectId);
  if (!project) throw new Error('project not found');

  const running = servers.get(project.id);
  if (running && (running.status === 'starting' || running.status === 'running')) {
    return record(running);
  }

  const cwd = projectDir(project);
  const command = (opts.command ?? project.commands?.dev ?? '').trim();
  if (!command) {
    throw new Error('no dev command for this project — set one or pass a command (e.g. "npm run dev")');
  }

  const shell = shellFor(command);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(':'),
    LANG: process.env.LANG || 'en_US.UTF-8',
    BROWSER: 'none',
  };
  if (opts.port) env.PORT = String(opts.port);

  const id = `serve-${Date.now().toString(36)}`;
  const entry: Internal = {
    id,
    projectId: project.id,
    command,
    cwd,
    pid: null,
    status: 'starting',
    port: opts.port ?? null,
    url: '',
    label: (opts.label ?? project.title ?? 'Preview').slice(0, 60),
    startedAt: Date.now(),
    endedAt: null,
    logs: '',
  };
  servers.set(project.id, entry);

  let proc: ChildProcess;
  try {
    proc = spawn(shell.file, shell.args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });
  } catch (err) {
    entry.status = 'failed';
    entry.error = (err as Error).message;
    entry.endedAt = Date.now();
    return record(entry);
  }
  entry.proc = proc;
  entry.pid = proc.pid ?? null;

  proc.stdout?.setEncoding('utf8');
  proc.stderr?.setEncoding('utf8');
  proc.stdout?.on('data', (chunk: string) => appendLog(entry, chunk));
  proc.stderr?.on('data', (chunk: string) => appendLog(entry, chunk));
  proc.on('error', (err) => {
    entry.status = 'failed';
    entry.error = err.message;
    entry.endedAt = Date.now();
  });
  proc.on('exit', (code, signal) => {
    if (entry.status !== 'stopped') {
      entry.status = code === 0 ? 'stopped' : 'failed';
      if (code && code !== 0) entry.error = `dev server exited with code ${code}${signal ? ` (${signal})` : ''}`;
    }
    entry.endedAt = Date.now();
  });

  store.addEvent({
    kind: 'run',
    title: `started dev server for “${project.title}”`,
    detail: command,
    project_id: project.id,
  });

  const deadline = Date.now() + Math.max(1_000, Math.min(60_000, opts.waitMs ?? 20_000));
  while (Date.now() < deadline) {
    if (entry.url) break;
    if (entry.status === 'failed') break;
    if (opts.port && (await portOpen(opts.port, 'localhost'))) {
      entry.port = opts.port;
      entry.url = `http://localhost:${opts.port}`;
      break;
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  entry.status =
    entry.status === 'failed' || entry.status === 'stopped' ? entry.status : 'running';

  if (entry.url) {
    store.setSurface({
      id: `surface-${Date.now().toString(36)}`,
      kind: 'browser',
      label: entry.label,
      url: entry.url,
      project_id: project.id,
      ts: Date.now(),
    });
  }

  return record(entry);
}

// A dev server outliving the engine is confusing; clean up when the engine exits.
process.once('exit', stopAll);
process.once('SIGINT', () => {
  stopAll();
  process.exit(0);
});
process.once('SIGTERM', () => {
  stopAll();
  process.exit(0);
});
