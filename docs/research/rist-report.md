# Five instructions are enough

**An evidence report on a reduced tool surface for coding agents**

Pilot · 40 sessions · 5 cells · `gpt-oss:120b-cloud` (ollama) · 1 seed · generated 2026-11-13

## Abstract

A coding agent's tool surface can be cut to five instructions — read, write, edit, run, ask — plus three optional extensions, without losing success on a measured task suite. Across 40 sessions on eight tasks, the five-instruction base solved every task the 25-tool harness did (8/8 against 8/8) and used 32.6% fewer tokens per solved task (8,390 against 12,443). The saving is in the fixed prefix of every call: 38.6% fewer prompt tokens per call, from a schema 75% smaller. The evidence is a pilot: one seed, one model, a suite at ceiling, and no task that requires an extension. It supports the viability of the cut, not a claim that it is equivalent.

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
| **base** (5) | `read`, `write`, `edit`, `run`, `ask` | load, store, masked store, execute, trap to the person |
| **+find** (1) | `find` | search inside files, or list paths — decided by the arguments |
| **+net** (1) | `fetch` | web search, or one page as text |
| **+agents** (1) | `delegate` | a child agent; synchronous, so there is no join instruction |
| **macros** (4) | `plan`, `serve`, `check_ui`, `remember` | fixed sequences, callable for a person, prose for a model |

Four rules define the cut:

1. **Broaden across objects, stay specific across effects.** A file and a directory are one verb; read, write, edit and run are four, because the risk and the permission differ.
2. **No modes.** A mode string is a branch the model can only take blind. `read` infers file-or-directory from the path, `fetch` infers search-or-page from the field, `find` infers content-or-path from `pattern` versus `glob`.
3. **Extensions are explicit.** `+find` does not imply `+net`; each one is a cost that can be declined.
4. **Macros are pseudo-instructions.** They expand to base sequences. They are never part of the instruction set.

Two further design decisions belong to the same argument. The `full` cell is a conventional granular harness of 25 tools, not any product's exact registry, so the comparison is about shape rather than a particular app. And an extension is only worth ratifying if, on a reference suite, it saves more than its schema costs — an admission test, in the spirit of an area budget.

## 3. Method

**Harness.** A task is a directory of files copied into a fresh workspace and committed as a git baseline. The agent is a model in a loop with native tool calls. Success is the task's own check exiting zero; nothing is judged from the transcript. The harness is standalone: no project system, no database, no application runtime.

**Cells.** 5 surfaces, each differing only in the tools exposed:

| cell | tools | schema chars | success | tokens / solved | calls / solved | steps | median wall |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `full` | 25 | 7,666 | 100.0% | 12,443 | 6.9 | 5.9 | 6.6s |
| `base` | 5 | 1,893 | 100.0% | 8,390 | 7.3 | 6.3 | 5.0s |
| `base+find` | 6 | 2,443 | 100.0% | 10,364 | 7.9 | 6.9 | 5.8s |
| `base+find+net` | 7 | 2,772 | 100.0% | 9,844 | 7.4 | 6.4 | 5.2s |
| `rist` | 8 | 3,099 | 87.5% | 10,035 | 7.3 | 5.5 | 4.1s |

**Tasks.** Eight: five `build` (a failing unit test, a Python function, an argument parser, a page check, a numeric sort) and three `composed` (extract a function across files, implement validation, fix a deep merge). Each names its own check command.

**Held constant.** Temperature 0; the base system prompt; the task text; a 6 KB cap on tool results; a repeat guard that refuses an identical call while the workspace is unchanged; 400-step backstop; four attempts at a transient provider error. The treatment is the tool list, and for one cell the macro sentences.

**Metrics.** Success; model calls; prompt and completion tokens; tool steps; wall time; wrong-tool calls; malformed calls; tool errors; stop reason; the check's exact output.

**Statistics.** The unit is the task. Success is compared with exact McNemar on run-level pairs and a task-clustered bootstrap of the per-task difference. Tokens are compared with a paired Wilcoxon signed-rank — exact for small n — and the headline is the Pareto frontier of success against cost per solved task. The non-inferiority margin was fixed at −5 points before the run.

## 4. Results

### 4.1 Success

Every cell solved at least seven of eight tasks; 4 solved all eight. The one failure was a provider 500, not a task failure (section 4.5). This is a ceiling: with seven tasks passing everywhere, success cannot distinguish the surfaces, and any non-inferiority verdict here is trivially true rather than earned.

### 4.2 Cost

| measure | `full` (25 tools) | `base` (5 tools) | change |
| --- | --- | --- | --- |
| schema size | 7,666 chars | 1,893 chars | −75% |
| prompt tokens / call | 1,704 | 1,046 | −38.6% |
| prompt tokens / run | 11,715 | 7,586 | −35.2% |
| completion tokens / run | 728 | 804 | +9.5% |
| calls / run | 6.9 | 7.3 | +5.5% |
| steps / run | 5.9 | 6.3 | +6.4% |
| **tokens / solved task** | **12,443** | **8,390** | **−32.6%** |

The base is the cheapest cell per solved task: 8,390 tokens against 12,443 for the 25-tool harness, a 32.6% reduction. Prompt tokens per call — the part that buys the tool schema, the history and the results — fall from 1,704 to 1,046, a 38.6% reduction, while the schema itself shrinks by 75%.

The gap between 75% and 32.6% is the point: the schema is only the fixed prefix of a call. Task text, tool results and history make up the rest and do not shrink when tools are removed.

Extensions add cost without adding success on this suite. Each one costs more per solved task than the base (`base+find` 10,364, `base+find+net` 9,844, `rist` 10,035); none is as expensive as the 25-tool harness, so an extension buys back part of the saving without recovering the capability it was added for. That is what a capability with no task to justify it looks like.

### 4.3 Paired comparison

| cell | Δ success | 95% CI | non-inferior | McNemar b/c | p | Δ tokens / run | token p | rank effect |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `base` | 0.0 pts | 0.0 to 0.0 | yes | 0/0 | 1.000 | -4,052 | 0.008 | -1.00 |
| `base+find` | 0.0 pts | 0.0 to 0.0 | yes | 0/0 | 1.000 | -2,078 | 0.148 | -0.61 |
| `base+find+net` | 0.0 pts | 0.0 to 0.0 | yes | 0/0 | 1.000 | -2,599 | 0.148 | -0.61 |
| `rist` | -12.5 pts | -37.5 to 0.0 | not shown | 1/0 | 1.000 | -3,662 | 0.148 | -0.61 |

For the base, the token difference is -4,052 per run with an exact p of 0.008 and a rank effect of -1.00 — every task moved the same way. At eight tasks that is the smallest p the test can produce, which is a statement about direction, not about size.

### 4.4 Where the saving comes from

Cutting the prefix by 658 tokens per call, across about 6.9 calls per run, is roughly 4,521 tokens saved per run. The base took 0.4 more calls per run than the full surface, costing about 392. Net: about 4,129 per run, approximately the measured difference.

That gives the design its budget: at these prices the base can absorb roughly 4.3 extra calls per run before the prefix saving is spent. Step inflation is the failure mode to watch, and on this suite it used 9% of the budget.

### 4.5 Failures

- **rist / css-page** — harness error: model 500: {"error":"Internal Server Error (ref: a6f6d788-db1c-4c85-a2fd-858b320f27ef)"}

The failure is reported, not dropped: it counts against the cell in the intent-to-treat analysis above. It is infrastructure, not behaviour — which is exactly why provider errors are retried four times and why a per-protocol number belongs beside the primary one.

## 5. What the evidence supports

- **Five instructions covered every task in the suite.** No failure was a missing capability: reads, writes, edits, shell commands and a question were enough. This is the part that could have falsified the design, and it did not.
- **The cut is cheaper, in the part of the bill it can control.** 32.6% fewer tokens per solved task, 38.6% fewer prompt tokens per call, with the direction consistent across all eight tasks.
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

```sh
node study/run.mjs --dry
node study/run.mjs --engines cloud --cells full,base,base+find,base+find+net,rist --seeds 0
node study/analyze.mjs
node study/report.mjs
```

Engine: `gpt-oss:120b-cloud` (ollama). Temperature 0; 400 steps; seeds [0]; cells ["full","base","base+find","base+find+net","rist"]. Per-session transcripts, workspace diffs and check output are under `study/runs/`; `study/results/runs.jsonl` is the record this report was generated from.

## Appendix: per task

| task | tier | `full` | `base` | `base+find` | `base+find+net` | `rist` |
| --- | --- | --- | --- | --- | --- | --- |
| cli-args | build | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| config-merge | composed | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| css-page | build | 100.0% | 100.0% | 100.0% | 100.0% | 0.0% |
| js-sum | build | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| py-wordcount | build | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| refactor-format | composed | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| sort-numbers | build | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| validation | composed | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
