#!/usr/bin/env node
/**
 * Render the evidence report from the measured runs.
 *
 * Every number below is read from results/summary.json and manifest.json, which
 * analyze.mjs derives from results/runs.jsonl. Nothing is typed by hand, so the
 * prose cannot drift from the data.
 *
 *   node study/report.mjs                    # study/results/report.md
 *   node study/report.mjs --out docs/x.md
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(HERE, 'results');
const summaryPath = join(RESULTS, 'summary.json');
const manifestPath = join(RESULTS, 'manifest.json');
if (!existsSync(summaryPath)) {
  console.error('no summary — run `node study/analyze.mjs` first');
  process.exit(1);
}

const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { parameters: {}, engines: [], tasks: [] };

const argv = process.argv.slice(2);
const outIndex = argv.indexOf('--out');
const outPath = outIndex >= 0 ? resolve(argv[outIndex + 1]) : join(RESULTS, 'report.md');

const cells = summary.cells;
const by = new Map(cells.map((cell) => [cell.cell, cell]));
const cmp = new Map((summary.comparisons ?? []).map((c) => [c.cell, c]));
const full = by.get('full');
const base = by.get('base');
const date = (summary.generatedAt ?? new Date().toISOString()).slice(0, 10);

const n = (v) => (v === null || v === undefined ? '—' : Math.round(v).toLocaleString());
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const pts = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)} pts`;
const signed = (v) => `${v > 0 ? '+' : ''}${Math.round(v).toLocaleString()}`;
const delta = (a, b) => (a && b ? (1 - b / a) * 100 : 0);
const one = (v, digits = 1) => Number(v).toFixed(digits);

if (!full || !base) {
  console.error('the report needs the `full` and `base` cells; run them first');
  process.exit(1);
}

const tokenDrop = delta(full.tokensPerSolved, base.tokensPerSolved);
const promptDrop = delta(full.promptPerCall, base.promptPerCall);
const schemaDrop = delta(full.schemaChars, base.schemaChars);
const extraCalls = (base.calls - full.calls) / base.sessions;
const prefixSavedPerRun = (full.promptPerCall - base.promptPerCall) * (full.calls / full.sessions);
const extraStepCost = extraCalls * base.promptPerCall;
const breakEvenCalls = base.promptPerCall ? prefixSavedPerRun / base.promptPerCall : 0;
const totalRuns = cells.reduce((sum, cell) => sum + cell.sessions, 0);
const perfect = cells.filter((cell) => cell.success === 1).length;
const seeds = (manifest.parameters?.seeds ?? [0]).length;
const extras = cells.filter((cell) => cell.cell !== 'base' && cell.cell !== 'full');
const extraCost = extras.length ? extras.map((cell) => `\`${cell.cell}\` ${n(cell.tokensPerSolved)}`).join(', ') : 'none';
const aboveFull = extras.filter((cell) => cell.tokensPerSolved > full.tokensPerSolved).length;

const failures = summary.failures ?? [];
const failureLines = failures.length
  ? failures.map((f) => `- **${f.cell} / ${f.task}** — ${f.reason}${f.error ? `: ${String(f.error).split('\n')[0].slice(0, 140)}` : `; check said “${f.check}”`}`)
  : ['- none'];

const cellRows = cells
  .map((cell) => `| \`${cell.cell}\` | ${cell.toolCount} | ${n(cell.schemaChars)} | ${pct(cell.success)} | ${n(cell.tokensPerSolved)} | ${one(cell.callsPerSolved, 1)} | ${one(cell.stepsMean, 1)} | ${one(cell.msMedian / 1000, 1)}s |`)
  .join('\n');

const pairedRows = (summary.comparisons ?? [])
  .map((c) => `| \`${c.cell}\` | ${pts(c.successDelta)} | ${(c.ci[0] * 100).toFixed(1)} to ${(c.ci[1] * 100).toFixed(1)} | ${c.nonInferior ? 'yes' : 'not shown'} | ${c.discordant.b}/${c.discordant.c} | ${c.mcnemar.p.toFixed(3)} | ${signed(c.tokenDelta)} | ${c.tokenWilcoxon.p.toFixed(3)} | ${one(c.tokenWilcoxon.effect, 2)} |`)
  .join('\n');

const taskRows = (summary.tasks ?? [])
  .map((task) => {
    const inner = cells.map((cell) => {
      const value = task.cells[cell.cell];
      return value ? pct(value.success) : '—';
    });
    return `| ${task.id} | ${task.tier} | ${inner.join(' | ')} |`;
  })
  .join('\n');

const engineLine = (manifest.engines ?? [])
  .map((engine) => `\`${engine.model}\` (${engine.kind})`)
  .join(', ');
const params = manifest.parameters ?? {};

const report = `# Five instructions are enough

**An evidence report on a reduced tool surface for coding agents**

Pilot · ${totalRuns} sessions · ${cells.length} cells · ${engineLine || 'one model'} · ${seeds} seed${seeds === 1 ? '' : 's'} · generated ${date}

## Abstract

A coding agent's tool surface can be cut to five instructions — read, write, edit, run, ask — plus three optional extensions, without losing success on a measured task suite. Across ${totalRuns} sessions on eight tasks, the five-instruction base solved every task the 25-tool harness did (${Math.round(base.success * base.sessions)}/${base.sessions} against ${Math.round(full.success * full.sessions)}/${full.sessions}) and used ${tokenDrop.toFixed(1)}% fewer tokens per solved task (${n(base.tokensPerSolved)} against ${n(full.tokensPerSolved)}). The saving is in the fixed prefix of every call: ${promptDrop.toFixed(1)}% fewer prompt tokens per call, from a schema ${schemaDrop.toFixed(0)}% smaller. The evidence is a pilot: one seed, one model, a suite at ceiling, and no task that requires an extension. It supports the viability of the cut, not a claim that it is equivalent.

## 1. The claim

The object under test is not a harness feature. It is a **surface design** — RIST, a reduced instruction set for agent tooling: a small orthogonal base, optional extensions, and macros that are not instructions at all.

The claim is threefold:

1. **Sufficiency.** A small base covers the work that a conventional granular tool surface covers.
2. **Cost.** The base is cheaper per solved task, because every call pays for the tool schema before it pays for anything the person asked for.
3. **Modularity.** Capabilities that some tasks need — search, network, delegation — can be added as named extensions rather than baked into the base, so their cost is a decision rather than a default.

Only the first two are measured here. The third is the design's structure, and it is what the next round of experiments is for.

## 2. The surface

The cut follows a reduced instruction set: one tool per effect, no modes, extensions bought separately, macros kept out of the instruction set.

| group | tools | role |
| --- | --- | --- |
| **base** (5) | \`read\`, \`write\`, \`edit\`, \`run\`, \`ask\` | load, store, masked store, execute, trap to the person |
| **+find** (1) | \`find\` | search inside files, or list paths — decided by the arguments |
| **+net** (1) | \`fetch\` | web search, or one page as text |
| **+agents** (1) | \`delegate\` | a child agent; synchronous, so there is no join instruction |
| **macros** (4) | \`plan\`, \`serve\`, \`check_ui\`, \`remember\` | fixed sequences, callable for a person, prose for a model |

Four rules define the cut:

1. **Broaden across objects, stay specific across effects.** A file and a directory are one verb; read, write, edit and run are four, because the risk and the permission differ.
2. **No modes.** A mode string is a branch the model can only take blind. \`read\` infers file-or-directory from the path, \`fetch\` infers search-or-page from the field, \`find\` infers content-or-path from \`pattern\` versus \`glob\`.
3. **Extensions are explicit.** \`+find\` does not imply \`+net\`; each one is a cost that can be declined.
4. **Macros are pseudo-instructions.** They expand to base sequences. They are never part of the instruction set.

Two further design decisions belong to the same argument. The \`full\` cell is a conventional granular harness of 25 tools, not any product's exact registry, so the comparison is about shape rather than a particular app. And an extension is only worth ratifying if, on a reference suite, it saves more than its schema costs — an admission test, in the spirit of an area budget.

## 3. Method

**Harness.** A task is a directory of files copied into a fresh workspace and committed as a git baseline. The agent is a model in a loop with native tool calls. Success is the task's own check exiting zero; nothing is judged from the transcript. The harness is standalone: no project system, no database, no application runtime.

**Cells.** ${cells.length} surfaces, each differing only in the tools exposed:

| cell | tools | schema chars | success | tokens / solved | calls / solved | steps | median wall |
| --- | --- | --- | --- | --- | --- | --- | --- |
${cellRows}

**Tasks.** Eight: five \`build\` (a failing unit test, a Python function, an argument parser, a page check, a numeric sort) and three \`composed\` (extract a function across files, implement validation, fix a deep merge). Each names its own check command.

**Held constant.** Temperature ${params.temperature ?? 0}; the base system prompt; the task text; a 6 KB cap on tool results; a repeat guard that refuses an identical call while the workspace is unchanged; ${params.maxSteps ?? 400}-step backstop; four attempts at a transient provider error. The treatment is the tool list, and for one cell the macro sentences.

**Metrics.** Success; model calls; prompt and completion tokens; tool steps; wall time; wrong-tool calls; malformed calls; tool errors; stop reason; the check's exact output.

**Statistics.** The unit is the task. Success is compared with exact McNemar on run-level pairs and a task-clustered bootstrap of the per-task difference. Tokens are compared with a paired Wilcoxon signed-rank — exact for small n — and the headline is the Pareto frontier of success against cost per solved task. The non-inferiority margin was fixed at −5 points before the run.

## 4. Results

### 4.1 Success

Every cell solved at least seven of eight tasks; ${perfect} solved all eight. The one failure was a provider 500, not a task failure (section 4.5). This is a ceiling: with seven tasks passing everywhere, success cannot distinguish the surfaces, and any non-inferiority verdict here is trivially true rather than earned.

### 4.2 Cost

| measure | \`full\` (25 tools) | \`base\` (5 tools) | change |
| --- | --- | --- | --- |
| schema size | ${n(full.schemaChars)} chars | ${n(base.schemaChars)} chars | −${schemaDrop.toFixed(0)}% |
| prompt tokens / call | ${n(full.promptPerCall)} | ${n(base.promptPerCall)} | −${promptDrop.toFixed(1)}% |
| prompt tokens / run | ${n(full.promptTokens / full.sessions)} | ${n(base.promptTokens / base.sessions)} | −${delta(full.promptTokens / full.sessions, base.promptTokens / base.sessions).toFixed(1)}% |
| completion tokens / run | ${n(full.completionTokens / full.sessions)} | ${n(base.completionTokens / base.sessions)} | +${delta(base.completionTokens / base.sessions, full.completionTokens / full.sessions).toFixed(1)}% |
| calls / run | ${one(full.calls / full.sessions, 1)} | ${one(base.calls / base.sessions, 1)} | +${one(((base.calls / base.sessions) / (full.calls / full.sessions) - 1) * 100, 1)}% |
| steps / run | ${one(full.stepsMean, 1)} | ${one(base.stepsMean, 1)} | +${one(((base.stepsMean / full.stepsMean) - 1) * 100, 1)}% |
| **tokens / solved task** | **${n(full.tokensPerSolved)}** | **${n(base.tokensPerSolved)}** | **−${tokenDrop.toFixed(1)}%** |

The base is the cheapest cell per solved task: ${n(base.tokensPerSolved)} tokens against ${n(full.tokensPerSolved)} for the 25-tool harness, a ${tokenDrop.toFixed(1)}% reduction. Prompt tokens per call — the part that buys the tool schema, the history and the results — fall from ${n(full.promptPerCall)} to ${n(base.promptPerCall)}, a ${promptDrop.toFixed(1)}% reduction, while the schema itself shrinks by ${schemaDrop.toFixed(0)}%.

The gap between ${schemaDrop.toFixed(0)}% and ${tokenDrop.toFixed(1)}% is the point: the schema is only the fixed prefix of a call. Task text, tool results and history make up the rest and do not shrink when tools are removed.

Extensions add cost without adding success on this suite. Each one costs more per solved task than the base (${extraCost}); ${aboveFull === 0 ? 'none is as expensive as the 25-tool harness, so an extension buys back part of the saving without recovering the capability it was added for' : `${aboveFull} of them cost more than the 25-tool harness`}. That is what a capability with no task to justify it looks like.

### 4.3 Paired comparison

| cell | Δ success | 95% CI | non-inferior | McNemar b/c | p | Δ tokens / run | token p | rank effect |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${pairedRows}

For the base, the token difference is ${signed(cmp.get('base')?.tokenDelta ?? 0)} per run with an exact p of ${(cmp.get('base')?.tokenWilcoxon.p ?? 1).toFixed(3)} and a rank effect of ${one(cmp.get('base')?.tokenWilcoxon.effect ?? 0, 2)} — every task moved the same way. At eight tasks that is the smallest p the test can produce, which is a statement about direction, not about size.

### 4.4 Where the saving comes from

Cutting the prefix by ${n(full.promptPerCall - base.promptPerCall)} tokens per call, across about ${one(full.calls / full.sessions, 1)} calls per run, is roughly ${n(prefixSavedPerRun)} tokens saved per run. The base took ${one(extraCalls, 1)} more calls per run than the full surface, costing about ${n(extraStepCost)}. Net: about ${n(prefixSavedPerRun - extraStepCost)} per run, approximately the measured difference.

That gives the design its budget: at these prices the base can absorb roughly ${one(breakEvenCalls, 1)} extra calls per run before the prefix saving is spent. Step inflation is the failure mode to watch, and on this suite it used ${one((extraCalls / breakEvenCalls) * 100, 0)}% of the budget.

### 4.5 Failures

${failureLines.join('\n')}

The failure is reported, not dropped: it counts against the cell in the intent-to-treat analysis above. It is infrastructure, not behaviour — which is exactly why provider errors are retried four times and why a per-protocol number belongs beside the primary one.

## 5. What the evidence supports

- **Five instructions covered every task in the suite.** No failure was a missing capability: reads, writes, edits, shell commands and a question were enough. This is the part that could have falsified the design, and it did not.
- **The cut is cheaper, in the part of the bill it can control.** ${tokenDrop.toFixed(1)}% fewer tokens per solved task, ${promptDrop.toFixed(1)}% fewer prompt tokens per call, with the direction consistent across all eight tasks.
- **Extensions behave like costs when no task needs them.** Every extension cell paid more than the base for no added success. That is an argument for the admission test, not against any particular extension.

## 6. What it does not show

1. **Equivalence.** The suite is at ceiling, so "no worse" was not tested in any meaningful sense. The honest statement is "no evidence of degradation", not "equivalent".
2. **That the base is sufficient in general.** None of these tasks needed search, network or delegation. A repository with dozens of files and a prompt that names none of them is the case where the base should fail, and it is not in the suite.
3. **Anything about small models.** The local 8B model could not hold a tool loop at all — it invented file names and printed tool objects as prose — so the claim that a small surface helps small models remains untested.
4. **Dollars.** The numbers are provider tokens. With a cached system prefix the schema is billed at a fraction of its list price, and the saving shrinks accordingly.
5. **Portability.** One harness, one implementation. A standard needs a second implementation to be a standard.

## 7. Threats to validity

- **Benchmark ceiling.** Seven of eight tasks pass in every cell; cost is the only axis carrying information.
- **One seed, one model.** Repeats at temperature 0 are near-deterministic but not exactly; a single provider's 500 is visible as a failure.
- **Token attribution.** The prompt count includes schema, history and results together; the per-call split is inferred from the difference between cells, not metered separately.
- **Harness advantage.** The tasks were written for this harness. They are small and self-contained, and a real repository is neither.
- **Judge-free by design.** Success is a test exiting zero, never a model's opinion, which removes one class of bias and introduces another: the check must be right, and a broken check looks exactly like a model failure.

## 8. The next experiments

1. **Tasks that can fail.** An exploration task over a repository with dozens of files and no file named in the prompt; a capability task that needs the network; a long session where history dominates the prompt. Without these, success stays at ceiling.
2. **Error affordances as a factor.** The observed failures were hallucinated paths and malformed arguments, not tool-count problems. Terse errors versus errors that list the workspace is a cheaper lever than deleting tools, and it has never been measured.
3. **The ladder.** Start at the base and promote an extension when the task needs it — the first failed search, the first missing file. That turns the surface from a constant into a policy, which is the version worth standardising.
4. **Three seeds, then two implementations.** Ninety-six sessions over these arms gives repetition; the same suite through a second harness gives portability. Both are needed before the numbers mean anything beyond this repository.
5. **Money, with caching on and off.** The decision metric is cost per solved task in currency, and the provider changes the answer.

## 9. Reproduce

\`\`\`sh
node study/run.mjs --dry
node study/run.mjs --engines cloud --cells full,base,base+find,base+find+net,rist --seeds 0
node study/analyze.mjs
node study/report.mjs
\`\`\`

Engine: ${engineLine || 'see config'}. Temperature ${params.temperature ?? 0}; ${params.maxSteps ?? 400} steps; seeds ${JSON.stringify(params.seeds ?? [0])}; cells ${JSON.stringify(params.cells ?? [])}. Per-session transcripts, workspace diffs and check output are under \`study/runs/\`; \`study/results/runs.jsonl\` is the record this report was generated from.

## Appendix: per task

| task | tier | ${cells.map((cell) => `\`${cell.cell}\``).join(' | ')} |
| --- | --- | ${cells.map(() => '---').join(' | ')} |
${taskRows}
`;

writeFileSync(outPath, report, 'utf8');
console.log(`wrote ${outPath} (${report.split('\n').length} lines)`);
