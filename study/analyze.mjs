#!/usr/bin/env node
/**
 * RIST report. Reads study/results/runs.jsonl and writes summary.json and
 * summary.md.
 *
 * The unit of analysis is the task, not the run: repetitions of one task are not
 * independent evidence. Success is the task's own check, never a judgement of
 * the transcript.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(HERE, 'results');
const file = join(RESULTS, 'runs.jsonl');
if (!existsSync(file)) {
  console.error('no runs yet — run `node study/run.mjs` first');
  process.exit(1);
}

const runs = readFileSync(file, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const alpha = 0.05;
const margin = 0.05;
const baselineCell = 'full';

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/* ---------------------------- statistics ---------------------------- */

function lgamma(x) {
  const g = [
    76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155,
    0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += g[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function binomTwoSided(k, n) {
  if (!n) return 1;
  const logs = [];
  for (let i = 0; i <= n; i++) logs.push(lgamma(n + 1) - lgamma(i + 1) - lgamma(n - i + 1) - n * Math.log(2));
  const observed = logs[k];
  const p = logs.filter((v) => v <= observed + 1e-12).reduce((sum, v) => sum + Math.exp(v), 0);
  return Math.min(1, p);
}

/** Exact McNemar on paired binary outcomes. */
function mcnemar(pairs) {
  const b = pairs.filter(([base, other]) => base && !other).length;
  const c = pairs.filter(([base, other]) => !base && other).length;
  return { b, c, n: b + c, p: binomTwoSided(Math.min(b, c), b + c) };
}

function normCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

/** Wilcoxon signed-rank on paired differences (zeros dropped). */
function wilcoxon(diffs) {
  const pairs = diffs.filter((d) => Math.abs(d) > 1e-12);
  const n = pairs.length;
  if (n < 2) return { n, w: 0, p: 1, effect: 0 };
  const ranked = pairs
    .map((d) => ({ d, abs: Math.abs(d) }))
    .sort((a, b) => a.abs - b.abs)
    .map((item, i) => ({ ...item, rank: i + 1 }));
  // average ranks for ties
  for (let i = 0; i < ranked.length; ) {
    let j = i;
    while (j + 1 < ranked.length && Math.abs(ranked[j + 1].abs - ranked[i].abs) < 1e-12) j += 1;
    const avg = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) ranked[k].rank = avg;
    i = j + 1;
  }
  const wPlus = ranked.filter((r) => r.d > 0).reduce((s, r) => s + r.rank, 0);
  const wMinus = ranked.filter((r) => r.d < 0).reduce((s, r) => s + r.rank, 0);

  // With a handful of tasks the normal approximation is worthless, so for
  // n <= 20 the null distribution is enumerated exactly (2^n sign patterns,
  // with tied ranks averaged and doubled to stay integral).
  let p;
  if (n <= 20) {
    let counts = new Map([[0, 1]]);
    for (const r of ranked) {
      const rank = Math.round(r.rank * 2);
      const next = new Map(counts);
      for (const [sum, count] of counts) next.set(sum + rank, (next.get(sum + rank) ?? 0) + count);
      counts = next;
    }
    const observed = Math.round(wPlus * 2);
    let le = 0;
    let ge = 0;
    for (const [sum, count] of counts) {
      if (sum <= observed) le += count;
      if (sum >= observed) ge += count;
    }
    p = Math.min(1, (2 * Math.min(le, ge)) / 2 ** n);
  } else {
    const mu = (n * (n + 1)) / 4;
    const sigma = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24);
    const z = sigma ? (wPlus - mu) / sigma : 0;
    p = Math.min(1, 2 * (1 - normCdf(Math.abs(z))));
  }
  return {
    n,
    w: Math.min(wPlus, wMinus),
    p,
    effect: (wPlus - wMinus) / (wPlus + wMinus || 1),
  };
}

function bootstrapCI(values, { n = 10000, random = mulberry32(42) } = {}) {
  const means = [];
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let j = 0; j < values.length; j++) sum += values[Math.floor(random() * values.length)];
    means.push(sum / values.length);
  }
  means.sort((a, b) => a - b);
  return [means[Math.floor(n * 0.025)], means[Math.floor(n * 0.975)]];
}

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------- aggregation ---------------------------- */

const cells = [...new Set(runs.map((r) => r.cell))];
const tasks = [...new Set(runs.map((r) => r.task.id))].sort();
const tokensOf = (r) => r.usage.prompt + r.usage.completion;

const summary = new Map();
for (const cell of cells) {
  const subset = runs.filter((r) => r.cell === cell);
  const solved = subset.filter((r) => r.success);
  const tokens = subset.reduce((s, r) => s + tokensOf(r), 0);
  const calls = subset.reduce((s, r) => s + r.usage.calls, 0);
  const stepsTotal = subset.reduce((s, r) => s + r.steps, 0);
  const byTask = new Map();
  for (const task of tasks) {
    const taskRuns = subset.filter((r) => r.task.id === task);
    if (!taskRuns.length) continue;
    byTask.set(task, {
      success: mean(taskRuns.map((r) => (r.success ? 1 : 0))),
      tokens: mean(taskRuns.map(tokensOf)),
      calls: mean(taskRuns.map((r) => r.usage.calls)),
      steps: mean(taskRuns.map((r) => r.steps)),
    });
  }
  summary.set(cell, {
    cell,
    sessions: subset.length,
    tasks: byTask.size,
    success: subset.length ? solved.length / subset.length : 0,
    taskSuccess: mean([...byTask.values()].map((v) => v.success)),
    tokens,
    tokensPerRun: subset.length ? tokens / subset.length : 0,
    tokensPerSolved: solved.length ? tokens / solved.length : null,
    promptTokens: subset.reduce((s, r) => s + r.usage.prompt, 0),
    completionTokens: subset.reduce((s, r) => s + r.usage.completion, 0),
    promptPerCall: calls ? subset.reduce((s, r) => s + r.usage.prompt, 0) / calls : 0,
    calls,
    callsPerSolved: solved.length ? calls / solved.length : null,
    stepsMean: subset.length ? stepsTotal / subset.length : 0,
    wrongTool: subset.reduce((s, r) => s + r.wrongTool, 0),
    malformed: subset.reduce((s, r) => s + r.malformed, 0),
    toolErrors: subset.reduce((s, r) => s + r.toolErrors, 0),
    repeats: subset.reduce((s, r) => s + r.repeats, 0),
    stepsTotal,
    msMedian: median(subset.map((r) => r.ms)),
    schemaChars: subset[0]?.surface?.schemaChars ?? 0,
    toolCount: subset[0]?.surface?.count ?? 0,
    tools: subset[0]?.surface?.tools ?? [],
    byTask,
  });
}

/* ------------------------- paired comparisons ------------------------- */

function paired(cell) {
  const base = summary.get(baselineCell);
  const other = summary.get(cell);
  if (!base || !other || cell === baselineCell) return null;

  const runPairs = [];
  for (const task of tasks) {
    for (const seed of [...new Set(runs.map((r) => r.seed))]) {
      const a = runs.find((r) => r.cell === baselineCell && r.task.id === task && r.seed === seed);
      const b = runs.find((r) => r.cell === cell && r.task.id === task && r.seed === seed);
      if (a && b) runPairs.push([a.success, b.success]);
    }
  }
  const taskDiffs = [];
  const tokenDiffs = [];
  for (const task of tasks) {
    const a = base.byTask.get(task);
    const b = other.byTask.get(task);
    if (!a || !b) continue;
    taskDiffs.push({ task, diff: b.success - a.success });
    tokenDiffs.push({ task, diff: b.tokens - a.tokens });
  }
  const ci = bootstrapCI(taskDiffs.map((d) => d.diff));
  const successDelta = mean(taskDiffs.map((d) => d.diff));
  return {
    cell,
    baseline: baselineCell,
    successDelta,
    ci,
    nonInferior: ci[0] > -margin,
    mcnemar: mcnemar(runPairs),
    taskWilcoxon: wilcoxon(taskDiffs.map((d) => d.diff)),
    tokenDelta: mean(tokenDiffs.map((d) => d.diff)),
    tokenWilcoxon: wilcoxon(tokenDiffs.map((d) => d.diff)),
    discordant: mcnemar(runPairs),
  };
}

const comparisons = cells.filter((c) => c !== baselineCell).map(paired).filter(Boolean);

/* ----------------------------- pareto ----------------------------- */

const frontier = [];
const points = [...summary.values()].filter((s) => s.tokensPerSolved !== null);
const sorted = [...points].sort((a, b) => a.tokensPerSolved - b.tokensPerSolved);
let best = -1;
for (const point of sorted) {
  if (point.taskSuccess > best) {
    frontier.push(point.cell);
    best = point.taskSuccess;
  }
}

const out = {
  generatedAt: new Date().toISOString(),
  sessions: runs.length,
  parameters: { alpha, margin, baseline: baselineCell, bootstrap: 10000, unit: 'task' },
  cells: [...summary.values()].map(({ byTask, ...rest }) => rest),
  tasks: tasks.map((task) => ({
    id: task,
    tier: runs.find((r) => r.task.id === task)?.task.tier ?? '',
    cells: Object.fromEntries([...summary].map(([cell, s]) => [cell, s.byTask.get(task) ?? null])),
  })),
  comparisons,
  pareto: frontier,
  failureCounts: runs
    .filter((r) => !r.success)
    .reduce((acc, r) => {
      const key = r.error ? 'harness error' : r.stopReason;
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {}),
  failures: runs
    .filter((r) => !r.success)
    .map((r) => ({
      cell: r.cell,
      task: r.task.id,
      reason: r.error ? 'harness error' : r.stopReason,
      error: r.error ?? null,
      check: String(r.check?.output ?? '').split('\n')[0].slice(0, 200),
    })),
};
writeFileSync(join(RESULTS, 'summary.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8');

/* ------------------------------ report ------------------------------ */

const pct = (v) => `${(v * 100).toFixed(1)}%`;
const num = (v) => (v === null ? '—' : Math.round(v).toLocaleString());
const md = [];
md.push('# RIST study report');
md.push('');
md.push(`Generated ${out.generatedAt.slice(0, 10)} · ${runs.length} sessions · ${tasks.length} tasks · ${cells.length} cells · unit of analysis: task`);
md.push('');
md.push('Success is the task\'s own check (a test, a build, or a harness assertion). A failure is a failure whether the model was wrong, ran out of steps, or stopped early.');
md.push('');
md.push('## Cells');
md.push('');
md.push('| cell | tools | schema | success | tokens / solved | calls / solved | steps | wrong tool | malformed | tool errors | median wall |');
md.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const s of summary.values()) {
  md.push(
    `| ${s.cell} | ${s.toolCount} | ${s.schemaChars.toLocaleString()} chars | ${pct(s.success)} | ${num(s.tokensPerSolved)} | ${s.callsPerSolved === null ? '—' : s.callsPerSolved.toFixed(1)} | ${s.stepsMean.toFixed(1)} | ${s.wrongTool} | ${s.malformed} | ${s.toolErrors} | ${(s.msMedian / 1000).toFixed(1)}s |`,
  );
}
md.push('');
md.push(`Tool errors and selection errors are counted, not inferred: an unknown tool name is a wrong-tool call, missing or unparseable arguments are malformed.`);
md.push('');
md.push('## Paired against `full`');
md.push('');
if (!comparisons.length) {
  md.push('_No reduced cell has runs yet._');
} else {
  md.push('| cell | Δ success | 95% CI | non-inferior (margin −5 pts) | McNemar b/c | p | Δ tokens / run | token p | rank effect |');
  md.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const c of comparisons) {
    md.push(
      `| ${c.cell} | ${(c.successDelta * 100).toFixed(1)} pts | ${(c.ci[0] * 100).toFixed(1)} to ${(c.ci[1] * 100).toFixed(1)} | ${c.nonInferior ? 'yes' : 'no'} | ${c.discordant.b}/${c.discordant.c} | ${c.mcnemar.p.toFixed(3)} | ${Math.round(c.tokenDelta).toLocaleString()} | ${c.tokenWilcoxon.p.toFixed(3)} | ${c.tokenWilcoxon.effect.toFixed(2)} |`,
    );
  }
  md.push('');
  md.push('McNemar is run-level and paired by task and seed; the CI is a task-clustered bootstrap of the per-task success difference. Non-inferiority is declared only when the CI lower bound is above the pre-registered −5 point margin.');
}
md.push('');
md.push('## Pareto frontier');
md.push('');
md.push('Points ordered by cost per solved task. A cell is on the frontier when no other cell is both cheaper and more successful.');
md.push('');
md.push('| cell | tokens / solved | success | frontier |');
md.push('| --- | --- | --- | --- |');
for (const point of sorted) {
  md.push(`| ${point.cell} | ${num(point.tokensPerSolved)} | ${pct(point.taskSuccess)} | ${frontier.includes(point.cell) ? 'yes' : ''} |`);
}
md.push('');
md.push('## Failures');
md.push('');
md.push(Object.entries(out.failureCounts).length
  ? Object.entries(out.failureCounts).map(([reason, count]) => `- ${reason}: ${count}`).join('\n')
  : '- none recorded');
md.push('');
md.push('## Per task');
md.push('');
md.push(`| task | tier | ${[...summary.keys()].join(' | ')} |`);
md.push(`| --- | --- | ${[...summary.keys()].map(() => '---').join(' | ')} |`);
for (const task of out.tasks) {
  const cellsText = [...summary.keys()].map((cell) => {
    const value = task.cells[cell];
    return value ? pct(value.success) : '—';
  });
  md.push(`| ${task.id} | ${task.tier} | ${cellsText.join(' | ')} |`);
}
md.push('');
md.push('---');
md.push('');
md.push('Fixed before the run: temperature 0, one system prompt per cell (identical prose; the tool enumeration and the four macro sentences are the treatment), 6 KB tool-result cap, a repeat guard that stops after the third identical call, and `maxSteps` from the manifest. Full transcripts, diffs and check output live under `study/runs/`.');
md.push('');

writeFileSync(join(RESULTS, 'summary.md'), md.join('\n'), 'utf8');
console.log(md.join('\n'));
