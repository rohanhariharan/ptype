import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import type { Store } from './store';
import { projectDir } from './workspace';
import { taskEvents } from './ledger';

/**
 * Tachyon launcher — starts a real agent that works the mesh. The CLIs are
 * one-shot (opencode run / claude -p do a single turn), so the engine runs a
 * worker loop: it hands the agent one ready task at a time, re-invoking until the
 * project's queue is empty. Requires dangerous auto-approve, hence the warning.
 */
export interface MeshAgent {
  id: string;
  label: string;
  bin: string;
  dangerous: boolean;
}

export interface MeshLaunch {
  id: string;
  agent: string;
  project_id: string;
  pid: number;
  started_at: number;
}

const AGENTS: Array<MeshAgent & { args: (p: string) => string[] }> = [
  { id: 'opencode', label: 'opencode', bin: 'opencode', dangerous: true, args: (p) => ['run', '--auto', p] },
  {
    id: 'claude-code',
    label: 'Claude Code',
    bin: 'claude',
    dangerous: true,
    args: (p) => ['-p', '--dangerously-skip-permissions', p],
  },
];

interface Worker extends MeshLaunch {
  aborted: boolean;
  proc?: import('node:child_process').ChildProcess;
}
const running = new Map<string, Worker>();
/** Projects the user has launched. The conductor/watchdog only auto-start work in
 *  these — creating tasks never starts an agent on its own. */
const activeProjects = new Set<string>();

export function listAgents(): MeshAgent[] {
  return AGENTS.map(({ id, label, bin, dangerous }) => ({ id, label, bin, dangerous }));
}

export function listRunning(): MeshLaunch[] {
  return [...running.values()].map(({ aborted, ...r }) => r);
}

/** Stop every running worker and kill its current child process. */
export function stopAll(): number {
  let n = 0;
  for (const w of running.values()) {
    w.aborted = true;
    try {
      w.proc?.kill('SIGTERM');
    } catch {
      /* ignore */
    }
    n++;
  }
  running.clear();
  activeProjects.clear();
  return n;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function agentForTitle(title: string): (typeof AGENTS)[number] | undefined {
  const m = title.match(/^\s*([A-Za-z0-9 _-]+?)\s*:/);
  if (!m) return undefined;
  const p = m[1].trim().toLowerCase();
  return AGENTS.find(
    (a) => a.id.toLowerCase() === p || a.label.toLowerCase() === p || (a.id === 'claude-code' && p === 'claude'),
  );
}

function agentBusy(agentId: string, projectId?: string): boolean {
  for (const r of running.values()) {
    if (r.agent === agentId && (!projectId || r.project_id === projectId)) return true;
  }
  return false;
}

function spawnEnv(): NodeJS.ProcessEnv {
  // The app launches from Finder with a minimal PATH; add the usual user bin dirs.
  return {
    ...process.env,
    PATH: [
      process.env.PATH,
      `${homedir()}/.opencode/bin`,
      '/opt/homebrew/bin',
      '/usr/local/bin',
      `${homedir()}/bin`,
      `${homedir()}/.local/bin`,
    ]
      .filter(Boolean)
      .join(':'),
  };
}

const BIN_DIRS = [
  `${homedir()}/.opencode/bin`,
  `${homedir()}/.claude/local`,
  `${homedir()}/.local/bin`,
  '/opt/homebrew/bin',
  '/usr/local/bin',
  `${homedir()}/bin`,
  ...(process.env.PATH ?? '').split(':'),
];

/** Resolve a CLI to an absolute path — spawn() won't use the child env's PATH. */
function resolveBin(bin: string): string {
  if (bin.includes('/')) return bin;
  for (const d of BIN_DIRS) {
    if (!d) continue;
    const p = `${d}/${bin}`;
    if (existsSync(p)) return p;
  }
  return bin;
}

function oneTaskPrompt(agent: MeshAgent, dir: string, taskId: string): string {
  return [
    `You are "${agent.id}", an agent on the ptype Tachyon mesh.`,
    `MCP server: http://localhost:8787/mcp (server name "ptype", tools namespaced like ptype_task_claim).`,
    `Do exactly ONE task, then stop. Do not claim any other task.`,
    ` 1. signal {wire:"C ${taskId}"}   (claim)`,
    ` 2. Do the work with your own tools inside the workspace: ${dir}`,
    ` 3. signal {wire:"D ${taskId}"}   (done) — or signal {wire:"F ${taskId} blocked"} if truly stuck.`,
  ].join('\n');
}

/** Spawn one headless turn for a single task; resolve when the process exits. */
function spawnOnce(store: Store, agent: (typeof AGENTS)[number], projectId: string, projectTitle: string, taskId: string, worker: Worker): Promise<void> {
  return new Promise((resolve) => {
    const project = store.project(projectId);
    const dir = project ? projectDir(project) : projectDir(projectTitle);
    // The workspace may not exist yet (a fresh project) — spawn would ENOENT on a missing cwd.
    try {
      mkdirSync(dir, { recursive: true });
    } catch {
      /* ignore */
    }
    const proc = spawn(resolveBin(agent.bin), agent.args(oneTaskPrompt(agent, dir, taskId)), {
      cwd: dir,
      detached: true,
      stdio: 'ignore',
      env: spawnEnv(),
    });
    proc.unref();
    worker.pid = proc.pid ?? worker.pid;
    worker.proc = proc;
    proc.on('exit', () => {
      worker.proc = undefined;
      resolve();
    });
    proc.on('error', (err) => {
      store.addEvent({ kind: 'mesh', title: `failed to start ${agent.label}: ${err.message}`, project_id: projectId });
      resolve();
    });
  });
}

/** Run the addressed agent through the project's queue (ready + flagged), one task per turn. */
async function workerLoop(store: Store, agent: (typeof AGENTS)[number], projectId: string, projectTitle: string, worker: Worker): Promise<void> {
  const tried = new Set<string>();
  for (;;) {
    if (worker.aborted) break;
    const pool = store
      .ledgerTasks({ project: projectId })
      .filter((t) => (t.interlink === 'ready' || t.interlink === 'flagged') && !tried.has(t.id));
    const mine = pool.filter((t) => {
      const a = agentForTitle(t.title);
      return a ? a.id === agent.id : !t.owner;
    });
    const task = mine[0];
    if (!task) break;
    tried.add(task.id);
    await spawnOnce(store, agent, projectId, projectTitle, task.id, worker);
    const after = store.task(task.id);
    if (after && after.state === 'done') {
      // good — move on
    } else if (after && !after.owner) {
      // never even claimed — the launch failed; stop to avoid a hot loop
      store.addEvent({ kind: 'mesh', title: `${agent.label} produced no progress — stopping`, project_id: projectId });
      break;
    }
    await delay(600);
  }
  running.delete(worker.id);
}

export function launch(store: Store, projectId: string, agentId: string): MeshLaunch {
  const agent = AGENTS.find((a) => a.id === agentId || a.label === agentId);
  if (!agent) throw new Error(`unknown agent: ${agentId}`);
  const project = store.projects().find((p) => p.id === projectId) ?? store.resolveProject(projectId);
  if (!project) throw new Error(`no project: ${projectId}`);

  const id = `mesh-${Date.now().toString(36)}`;
  const worker: Worker = { id, agent: agent.id, project_id: project.id, pid: 0, started_at: Date.now(), aborted: false };
  running.set(id, worker);
  activeProjects.add(project.id);
  store.addEvent({ kind: 'mesh', title: `launched ${agent.label} on “${project.title}”`, detail: project.id, project_id: project.id });
  void workerLoop(store, agent, project.id, project.title, worker);
  return { id, agent: agent.id, project_id: project.id, pid: 0, started_at: worker.started_at };
}

const attempted = new Map<string, number>();

function startForTask(store: Store, taskId: string, cooldownMs = 0): void {
  if (cooldownMs) {
    const last = attempted.get(taskId) ?? 0;
    if (Date.now() - last < cooldownMs) return;
  }
  const t = store.task(taskId);
  // Only auto-start work in projects the user has explicitly launched.
  if (!t || !t.project_id || !activeProjects.has(t.project_id)) return;
  // Addressed task → that agent; otherwise the project's default worker (opencode).
  const agent = agentForTitle(t.title) ?? AGENTS[0];
  if (agentBusy(agent.id, t.project_id)) return;
  const project = store.projects().find((p) => p.id === t.project_id);
  if (!project) return;
  attempted.set(taskId, Date.now());
  try {
    launch(store, t.project_id, agent.id);
  } catch {
    /* ignore */
  }
}

/**
 * The conductor: when a task becomes ready and it is addressed to an agent, start
 * that agent — so `finish(A)` releasing B starts B automatically. Also picks up
 * already-ready addressed tasks at boot, and a watchdog re-scans so an orphaned
 * ready task (a launch that produced no claim) is retried instead of stalling.
 */
export function startConductor(store: Store): void {
  taskEvents.on('task', (e: { kind: string; task_id: string }) => {
    if (e.kind === 'task.ready') startForTask(store, e.task_id);
  });
  for (const t of store.ledgerTasks()) {
    if (t.interlink === 'ready' || t.interlink === 'flagged') startForTask(store, t.id);
  }
  const timer = setInterval(() => {
    for (const t of store.ledgerTasks({ state: 'ready' })) startForTask(store, t.id, 60_000);
  }, 20_000);
  timer.unref?.();
}
