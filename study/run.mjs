#!/usr/bin/env node
/**
 * RIST study runner.
 *
 *   node study/run.mjs --dry
 *   node study/run.mjs --cells rist --tasks js-sum --engines small --seeds 0
 *   node study/run.mjs --cells full,rist --jobs 4
 *
 * For every (cell, engine, task, seed) it builds a fresh workspace from the
 * task's files, runs the agent loop against the model, then runs the task's
 * own check in that workspace. Success is the check's exit code — never a
 * judgement about the transcript.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, appendFileSync, rmSync, cpSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAgent } from './lib/agent.mjs';
import { requireEngine } from './lib/model.mjs';
import { runShell, surfaceInfo, surfaceTools, clip, CELLS } from './lib/tools.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const RUNS = join(HERE, 'runs');
const RESULTS = join(HERE, 'results');

const argv = process.argv.slice(2);
function flag(name, fallback) {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const next = argv[i + 1];
  return next && !next.startsWith('--') ? next : true;
}
function list(value, fallback) {
  if (value === undefined || value === null || value === true) return fallback;
  return String(value).split(',').map((v) => v.trim()).filter(Boolean);
}

const dry = Boolean(flag('dry', false));
const force = Boolean(flag('force', false));
const keep = !Boolean(flag('no-keep', false));
const jobs = Math.max(1, Number(flag('jobs', 1)) || 1);
const maxSteps = Number(flag('max-steps', 0)) || 0;
const timeoutMs = Number(flag('timeout', 0)) || 0;
const verbose = Boolean(flag('verbose', false));

const configPath = resolve(ROOT, String(flag('config', 'study/config.json')));
const config = JSON.parse(readFileSync(configPath, 'utf8'));

const cellNames = list(flag('cells', config.cells));
for (const cell of cellNames) if (!CELLS.includes(cell)) throw new Error(`unknown cell ${cell} (use ${CELLS.join(', ')})`);

const engineIds = list(flag('engines', Object.keys(config.engines)));
const engines = engineIds.map((id) => {
  const engine = config.engines[id];
  if (!engine) throw new Error(`unknown engine ${id} (use ${Object.keys(config.engines).join(', ')})`);
  return { id, ...engine };
});

const seeds = list(flag('seeds', config.seeds ?? [0])).map(Number);
const steps = maxSteps || Number(config.maxSteps ?? 400);
const runTimeout = timeoutMs || Number(config.runTimeoutMs ?? 1200000);

const taskFilter = list(flag('tasks', null));
const allTasks = [];
for (const tier of readdirSync(join(HERE, 'tasks'))) {
  const tierDir = join(HERE, 'tasks', tier);
  if (!existsSync(tierDir)) continue;
  for (const dir of readdirSync(tierDir)) {
    const specPath = join(tierDir, dir, 'task.json');
    if (!existsSync(specPath)) continue;
    const spec = JSON.parse(readFileSync(specPath, 'utf8'));
    allTasks.push({ ...spec, dir: join(tierDir, dir), tier: spec.tier ?? tier });
  }
}
const tasks = taskFilter
  ? allTasks.filter((task) => taskFilter.includes(task.id) || taskFilter.includes(task.tier))
  : allTasks;
if (!tasks.length) throw new Error('no tasks selected');

const runs = [];
for (const engine of engines) {
  for (const cell of cellNames) {
    for (const task of tasks) {
      for (const seed of seeds) runs.push({ engine, cell, task, seed });
    }
  }
}

if (dry) {
  console.log(`${tasks.length} tasks · ${cellNames.length} cells · ${engines.length} engines · ${seeds.length} seeds · ${runs.length} sessions\n`);
  console.log('tasks');
  for (const task of tasks) console.log(`  ${task.tier.padEnd(9)} ${task.id.padEnd(16)} ${task.check.cmd}`);
  console.log('\nsurfaces');
  for (const cell of cellNames) {
    const info = surfaceInfo(cell);
    console.log(`  ${cell.padEnd(14)} ${String(info.count).padStart(2)} tools · ${info.schemaChars} schema chars · ${info.promptChars} prompt chars`);
    console.log(`    ${info.tools.join(', ')}`);
  }
  console.log('\nengines');
  for (const engine of engines) console.log(`  ${engine.id.padEnd(10)} ${engine.kind} ${engine.model} @ ${engine.url}`);
  process.exit(0);
}

mkdirSync(RESULTS, { recursive: true });
mkdirSync(RUNS, { recursive: true });
for (const engine of engines) requireEngine(engine);

function git(cwd, args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function prepare(run, work) {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const files = join(run.task.dir, 'files');
  if (existsSync(files)) cpSync(files, work, { recursive: true });
  git(work, ['init', '-q']);
  git(work, ['-c', 'user.name=rist', '-c', 'user.email=rist@local', 'add', '-A']);
  git(work, ['-c', 'user.name=rist', '-c', 'user.email=rist@local', 'commit', '-q', '-m', 'baseline']);
}

async function runOne(run, index, total) {
  const cellDir = run.cell.replace(/\//g, '-');
  const runDir = join(RUNS, cellDir, run.engine.id, run.task.id, `seed-${run.seed}`);
  const work = join(runDir, 'work');
  const recordPath = join(runDir, 'run.json');
  if (existsSync(recordPath) && !force) {
    if (verbose) console.log(`[${index}/${total}] skip ${run.cell} ${run.engine.id} ${run.task.id} s${run.seed}`);
    return JSON.parse(readFileSync(recordPath, 'utf8'));
  }
  mkdirSync(runDir, { recursive: true });
  prepare(run, work);

  const surface = surfaceInfo(run.cell);
  const tools = surfaceTools(run.cell);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), runTimeout);
  const startedAt = new Date().toISOString();
  let result;
  let error = null;
  try {
    result = await runAgent({
      engine: run.engine,
      cell: run.cell,
      task: run.task.prompt,
      root: work,
      tools,
      maxSteps: steps,
      temperature: 0,
      answers: run.task.answers ?? {},
      signal: ac.signal,
      onEvent: (event) => {
        if (verbose) console.log(`    · ${event.name} ${event.ok ? 'ok' : 'fail'} ${event.ms}ms`);
      },
    });
  } catch (err) {
    error = err.message;
  } finally {
    clearTimeout(timer);
  }

  const check = await runShell(work, run.task.check.cmd, { timeoutMs: run.task.check.timeoutMs ?? 120000 });
  const changed = git(work, ['status', '--porcelain'])
    .split('\n')
    .map((line) => line.slice(3).trim())
    .filter(Boolean);
  git(work, ['-c', 'user.name=rist', '-c', 'user.email=rist@local', 'add', '-A']);
  git(work, ['-c', 'user.name=rist', '-c', 'user.email=rist@local', 'commit', '-q', '-m', 'result', '--allow-empty']);
  const commit = git(work, ['rev-parse', 'HEAD']);
  const diff = git(work, ['show', '--stat', '--oneline', '--format=', 'HEAD']);

  const record = {
    run: `${run.cell}__${run.engine.id}__${run.task.id}__s${run.seed}`,
    cell: run.cell,
    engine: { id: run.engine.id, kind: run.engine.kind, model: run.engine.model, url: run.engine.url },
    task: { id: run.task.id, tier: run.task.tier },
    seed: run.seed,
    startedAt,
    surface: { count: surface.count, schemaChars: surface.schemaChars, promptChars: surface.promptChars, tools: surface.tools },
    maxSteps: steps,
    temperature: 0,
    error,
    success: Boolean(check.ok) && !error,
    check: { cmd: run.task.check.cmd, ok: check.ok, code: check.code, timedOut: check.timedOut, ms: check.ms, output: clip(check.output, 3000) },
    commit,
    changed,
    diff: clip(diff, 2000),
    usage: result?.usage ?? { prompt: 0, completion: 0, calls: 0, reasoning: 0 },
    steps: result?.steps ?? 0,
    wrongTool: result?.wrongTool ?? 0,
    malformed: result?.malformed ?? 0,
    toolErrors: result?.toolErrors ?? 0,
    repeats: result?.repeats ?? 0,
    stopReason: result?.stopReason ?? 'error',
    ms: result?.ms ?? 0,
    questions: result?.questions ?? [],
    events: result?.events ?? [],
    finalText: clip(result?.text ?? '', 4000),
  };

  writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  appendFileSync(join(RESULTS, 'runs.jsonl'), `${JSON.stringify(record)}\n`, 'utf8');
  if (!keep) rmSync(work, { recursive: true, force: true });

  const tok = record.usage.prompt + record.usage.completion;
  console.log(
    `[${index}/${total}] ${run.cell} · ${run.engine.id} · ${run.task.id} · s${run.seed} → ${record.success ? 'pass' : 'fail'} ` +
      `(${record.steps} steps, ${tok.toLocaleString()} tok, ${Math.round(record.ms / 1000)}s, ${record.stopReason})${error ? ` · ${error.slice(0, 80)}` : ''}`,
  );
  return record;
}

async function pool(items, size, worker) {
  let next = 0;
  let done = 0;
  const out = [];
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await worker(items[index], index + 1, items.length);
      done += 1;
    }
  });
  await Promise.all(lanes);
  return out;
}

const manifest = {
  startedAt: new Date().toISOString(),
  parameters: { temperature: 0, maxSteps: steps, runTimeoutMs: runTimeout, seeds, cells: cellNames },
  engines: engines.map(({ id, kind, model, url }) => ({ id, kind, model, url })),
  tasks: tasks.map((task) => ({ id: task.id, tier: task.tier, check: task.check.cmd })),
  surfaces: cellNames.map((cell) => surfaceInfo(cell)),
};
writeFileSync(join(RESULTS, `manifest-${engines.map((e) => e.id).join('+')}.json`), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
// The canonical manifest describes the run the paper is built on. A later run
// with a different engine must not overwrite it.
if (!existsSync(join(RESULTS, 'manifest.json'))) {
  writeFileSync(join(RESULTS, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

console.log(`\n${runs.length} sessions · ${jobs} job${jobs === 1 ? '' : 's'}`);
const finished = await pool(runs, jobs, runOne);

const byCell = new Map();
for (const record of finished.filter(Boolean)) {
  const bucket = byCell.get(record.cell) ?? { runs: 0, pass: 0, tokens: 0, steps: 0 };
  bucket.runs += 1;
  bucket.pass += record.success ? 1 : 0;
  bucket.tokens += record.usage.prompt + record.usage.completion;
  bucket.steps += record.steps;
  byCell.set(record.cell, bucket);
}
console.log('\ncell            pass        tokens      steps');
for (const [cell, b] of byCell) {
  console.log(
    `${cell.padEnd(14)} ${String(`${b.pass}/${b.runs}`).padEnd(10)} ${String(b.tokens.toLocaleString()).padEnd(11)} ${b.steps}`,
  );
}
console.log(`\nrun \`node study/analyze.mjs\` for the report.`);
