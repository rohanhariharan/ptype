#!/usr/bin/env node
/**
 * Cross-model tables. Reads results/runs.jsonl plus every results/runs-*.jsonl,
 * deduplicates by run id, and emits:
 *
 *   study/results/models.md          markdown tables
 *   paper/table-models.tex           LaTeX macros for the paper
 *
 * One ledger per engine keeps analyze.mjs single-model and this script
 * multi-model. Nothing here decides anything; it only aggregates the runs.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const RESULTS = join(HERE, 'results');
const config = JSON.parse(readFileSync(join(HERE, 'config.json'), 'utf8'));

const ledgers = existsSync(RESULTS)
  ? readdirSync(RESULTS)
      .filter((name) => /^runs-.*\.jsonl$/.test(name))
      .map((name) => join(RESULTS, name))
  : [];

const files = [join(RESULTS, 'runs.jsonl'), ...ledgers];
const runs = [];
const seen = new Set();
for (const file of files) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const run = JSON.parse(line);
    if (seen.has(run.run)) continue;
    seen.add(run.run);
    runs.push(run);
  }
}
if (!runs.length) {
  console.error('no runs found');
  process.exit(1);
}

const metaOf = (id) => {
  const engine = config.engines?.[id] ?? {};
  return {
    id,
    model: engine.model ?? id,
    params: engine.params ?? '',
    billions: Number(engine.paramBillions ?? 0),
  };
};

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const n = (v) => (v === null || v === undefined ? '--' : Math.round(v).toLocaleString('en-US'));
const one = (v) => Number(v ?? 0).toFixed(1);
const pct = (v) => `${(Number(v ?? 0) * 100).toFixed(1)}\\%`;
const tok = (r) => r.usage.prompt + r.usage.completion;

const models = [...new Set(runs.map((r) => r.engine.id))]
  .map(metaOf)
  .sort((a, b) => b.billions - a.billions);
const cells = [...new Set(runs.map((r) => r.cell))];

const groups = new Map();
for (const run of runs) {
  const key = `${run.engine.id}::${run.cell}`;
  const list = groups.get(key) ?? [];
  list.push(run);
  groups.set(key, list);
}

function summarise(list) {
  const solved = list.filter((r) => r.success);
  const prompt = list.reduce((sum, r) => sum + r.usage.prompt, 0);
  const completion = list.reduce((sum, r) => sum + r.usage.completion, 0);
  const reasoning = list.reduce((sum, r) => sum + (r.usage.reasoning ?? 0), 0);
  const calls = list.reduce((sum, r) => sum + r.usage.calls, 0);
  return {
    sessions: list.length,
    success: list.length ? solved.length / list.length : 0,
    tokensPerSolved: solved.length ? (prompt + completion) / solved.length : null,
    promptPerSolved: solved.length ? prompt / solved.length : null,
    reasoningShare: completion ? reasoning / completion : 0,
    callsPerSolved: solved.length ? calls / solved.length : null,
    steps: mean(list.map((r) => r.steps)),
    schemaChars: list[0]?.surface?.schemaChars ?? 0,
    toolCount: list[0]?.surface?.count ?? 0,
    msMedian: list.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0,
  };
}

const table = new Map();
for (const model of models) {
  for (const cell of cells) {
    const list = groups.get(`${model.id}::${cell}`);
    if (list?.length) table.set(`${model.id}::${cell}`, summarise(list));
  }
}

const baseVsFull = (model) => {
  const full = table.get(`${model.id}::full`);
  const base = table.get(`${model.id}::base`);
  if (!full?.tokensPerSolved || !base?.tokensPerSolved) return null;
  return (1 - base.tokensPerSolved / full.tokensPerSolved) * 100;
};

/* ------------------------------ markdown ------------------------------ */

const md = [];
md.push('# Model results');
md.push('');
md.push(`${runs.length} sessions · ${models.length} models · success is the task's own check`);
md.push('');
md.push('| model | params | sessions | cells | base vs full |');
md.push('| --- | --- | --- | --- | --- |');
for (const model of models) {
  const own = runs.filter((r) => r.engine.id === model.id);
  const drop = baseVsFull(model);
  md.push(
    `| ${model.model} | ${model.params} | ${own.length} | ${cells.filter((cell) => table.has(`${model.id}::${cell}`)).length} | ${drop === null ? '--' : `-${drop.toFixed(1)}%`} |`,
  );
}
md.push('');
md.push('Reasoning share is the part of completion tokens the provider reports as hidden reasoning. It is counted in the bill and shown separately here.');
md.push('');

md.push('## Base against full, by model');
md.push('');
md.push('| model | params | surface | success | tokens / solved | prompt / solved | reasoning share | calls / solved | steps |');
md.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const model of models) {
  for (const cell of ['full', 'base']) {
    const s = table.get(`${model.id}::${cell}`);
    if (!s) continue;
    md.push(
      `| ${model.model} | ${model.params} | \`${cell}\` | ${(s.success * 100).toFixed(1)}% | ${n(s.tokensPerSolved)} | ${n(s.promptPerSolved)} | ${(s.reasoningShare * 100).toFixed(0)}% | ${one(s.callsPerSolved)} | ${one(s.steps)} |`,
    );
  }
}
md.push('');

md.push('## Every cell, by model');
for (const model of models) {
  const rows = cells.map((cell) => ({ cell, s: table.get(`${model.id}::${cell}`) })).filter((row) => row.s);
  if (!rows.length) continue;
  md.push('');
  md.push(`### ${model.model} (${model.params})`);
  md.push('');
  md.push('| cell | tools | success | tokens / solved | prompt / solved | reasoning share | calls / solved | steps |');
  md.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const { cell, s } of rows) {
    md.push(
      `| \`${cell}\` | ${s.toolCount} | ${(s.success * 100).toFixed(1)}% | ${n(s.tokensPerSolved)} | ${n(s.promptPerSolved)} | ${(s.reasoningShare * 100).toFixed(0)}% | ${one(s.callsPerSolved)} | ${one(s.steps)} |`,
    );
  }
}
writeFileSync(join(RESULTS, 'models.md'), `${md.join('\n')}\n`, 'utf8');

/* ------------------------------- latex -------------------------------- */

const esc = (value) => String(value).replace(/_/g, '\\_');
const cellRow = (model, cell, s) =>
  `${esc(model.model)} & ${esc(model.params)} & \\texttt{${cell}} & ${s.toolCount} & ${(s.success * 100).toFixed(0)}\\% & ${n(s.tokensPerSolved)} & ${one(s.steps)} \\\\`;

const allRows = models
  .flatMap((model) => cells.map((cell) => ({ model, cell, s: table.get(`${model.id}::${cell}`) })))
  .filter((row) => row.s)
  .map(({ model, cell, s }) => cellRow(model, cell, s))
  .join('\n');

const modelRows = models
  .map((model) => {
    const drop = baseVsFull(model);
    const full = table.get(`${model.id}::full`);
    const base = table.get(`${model.id}::base`);
    if (!full || !base) return '';
    return `${esc(model.model)} & ${esc(model.params)} & ${(full.success * 100).toFixed(0)}\\% & ${n(full.tokensPerSolved)} & ${(base.success * 100).toFixed(0)}\\% & ${n(base.tokensPerSolved)} & ${drop === null ? '--' : `-${drop.toFixed(1)}\\%`} \\\\`;
  })
  .filter(Boolean)
  .join('\n');

const latex = `% generated by study/tables.mjs — do not edit
\\newcommand{\\ModelCellsTable}{%
\\begin{tabular}{llrrrrr}
\\toprule
model & params & surface & tools & success & tokens / solved & steps \\\\
\\midrule
${allRows}
\\bottomrule
\\end{tabular}
}
\\newcommand{\\ModelBaseTable}{%
\\begin{tabular}{llrrrrr}
\\toprule
model & params & full success & full tokens & base success & base tokens & change \\\\
\\midrule
${modelRows}
\\bottomrule
\\end{tabular}
}
`;
writeFileSync(join(ROOT, 'paper', 'table-models.tex'), latex, 'utf8');

console.log(`wrote results/models.md and paper/table-models.tex from ${runs.length} sessions across ${models.length} models`);
for (const model of models) {
  const seenCells = cells.filter((cell) => table.has(`${model.id}::${cell}`));
  console.log(`  ${model.model.padEnd(22)} ${model.params.padEnd(10)} ${seenCells.length} cells · base vs full ${baseVsFull(model) === null ? '--' : `-${baseVsFull(model).toFixed(1)}%`}`);
}
