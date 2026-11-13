# RIST: does a smaller tool surface make a coding agent better?

_Research plan · draft 12 November 2026 · owner: Rohan · status: harness built, pilot run_

## Claim

A harness that exposes **eight primitives** and keeps everything else as
engine-side macros or instruction text will solve the same tasks as a
twenty-five-tool harness, at lower cost per solved task and with fewer
tool-selection errors — and the effect will be larger for small models than for
frontier models.

That is the whole paper. Everything below exists to make it falsifiable.

## Research questions

- **RQ1.** Does tool-surface size affect task success in a verification-gated
  coding agent?
- **RQ2.** Does it affect the cost of a solved task (tokens, model calls, wall
  clock)?
- **RQ3.** Is the effect larger on an 8B local model than on a frontier model?
- **RQ4.** For the sequences that matter, is "recipe as macro" cheaper than
  "recipe as instruction the model composes"?

## Hypotheses

| id | hypothesis | direction | primary metric |
| --- | --- | --- | --- |
| H1 | 8 tools is non-inferior to 25 on success | success₈ ≥ success₂₅ − 0.05 | task success |
| H2 | 8 tools costs less per solved task | tokens₈ < tokens₂₅ | tokens per solved task |
| H3 | 8 tools has fewer selection errors | errors₈ < errors₂₅ | wrong-tool + malformed rate |
| H4 | the gap is larger for the small model | interaction term | success × model |

H1 is deliberately **non-inferiority**, not superiority: the interesting claim is
that you lose nothing by shrinking the surface.

## Variables

**Independent (manipulated)**

| factor | levels |
| --- | --- |
| tool surface | `full` (25 granular tools) · `mixed` (8 primitives + 4 macros) · `rist` (8 primitives) |
| recipe placement | `schema` (macros are callable tools) · `prose` (macros live in the instruction) |
| model class | `frontier` (pinned hosted model) · `small` (pinned 8B local model) |

`recipe placement` only applies to `mixed`; the other surfaces are fixed, which
gives four analysed cells: `full`, `mixed/schema` (12 tools), `mixed/prose` (8
tools plus four macro sentences) and `rist` (8 tools).

**Dependent**

| metric | definition |
| --- | --- |
| task success | the task's own check passes (tests, build, or the harness assertion) and a commit exists. Binary, per run |
| calls | model calls in the session |
| tokens in / out | provider-reported usage, summed |
| cost per solved task | Σ(prompt + completion) ÷ solved tasks |
| calls per solved task | Σ calls ÷ solved tasks |
| wrong-tool rate | calls whose tool does not exist or cannot serve the request ÷ all calls |
| malformed rate | calls whose arguments fail schema validation ÷ all calls |
| wall clock | first token to last token, model time only |
| steps to solution | tool executions before the check passes |

**Controlled**

temperature 0 · top_p provider default · identical system prompt except the tool
list · identical task text · identical repo commit · max steps 400 · `num_ctx`
131072 · auto-compaction **off** (so context effects don't confound) · permission
gating on, with a scripted auto-allow so prompts don't stall runs.

## Design

**Harness.** The measurement is standalone (`study/`): a plain directory, the
tool list, and a model in a loop. There are no projects, no database and no
application runtime, so a result is a property of the tool surface rather than
of the product that happens to host it. Success is the task's own check exiting
zero; nothing is judged from the transcript.

The surface is cut like a reduced instruction set: a five-instruction **base**
(`read`, `write`, `edit`, `run`, `ask` — load, store, masked store, execute,
trap to the person), three optional **extensions** (`+find`, `+net`, `+agents`),
and four **macros** (`plan`, `serve`, `check_ui`, `remember`) that are pseudo-
instructions and never part of the base. No instruction takes a mode: `read`
infers file-or-directory from the path, `fetch` infers search-or-page from the
field, `find` infers content-or-path from its arguments. `rist` is the base with
all three extensions, so it stays at eight tools.

The `full` cell is a conventional 25-tool granular harness of the same
capability, not the app's registry: it keeps the pre-registered count and shape
without importing anything the app owns. Tool counts and schema sizes are
measured from the live registry, not typed into a table.

**Tasks.** 40 instances, three tiers:

| tier | n | source | success defined by |
| --- | --- | --- | --- |
| real | 20 | SWE-bench-verified subset | the instance's own tests |
| build | 12 | synthetic: page with a failing check, CLI with a failing assertion, parser with edge cases | harness assertions |
| composed | 8 | 3+ steps: read, edit, run, verify | harness assertions |

Tier is a blocking factor, balanced across conditions.

**Runs.** Each task × condition × model is run **3 times** (seeds 0–2). Unit of
analysis is the task: per-task success is the mean of its three runs, which
avoids pseudo-replication.

**Cells.** 4 analysed cells × 2 model classes × 40 tasks × 3 runs = 960 sessions: 720 in the three-surface primary comparison, plus a 240-session `mixed/prose` arm for RQ4.

**Randomisation.** Task order shuffled per cell with a fixed seed; no cell runs
all of one tier together.

**Pilot.** Eight tasks, one seed, one model, five exploratory arms (`base`,
`base+find`, `base+find+net`, `rist`, `full`): a smoke test of the harness, not
a result. Success was at the ceiling, so it measures cost: `base` solved every
task `full` did and used 4,052 fewer tokens per run (exact Wilcoxon p = 0.008,
rank effect −1.00); the extensions cost tokens without adding success on this
suite. It also caught three harness bugs (a `$` in an edit mangled by
`String.replace`, a re-read after an edit mistaken for a loop, and transient
provider 500s failing whole runs) and one design lesson: a second way to change
a file (`apply_patch`) diverted the model from the working path and cost the
`full` cell three tasks until it was replaced with `delete_file`.

**Sample size.** With 40 paired tasks, a 5-point non-inferiority margin is
detectable at 80% power when the discordant fraction is below ~0.2 (McNemar).
Cost differences of 25% are detectable at α = 0.05 with paired Wilcoxon given
the variance we saw in the pilot (tokens SD ≈ 35%).

## Analysis

1. **Primary.** McNemar on run-level success (25 vs 8), and a paired Wilcoxon on
   per-task success as a robustness check. Non-inferiority declared if the 95% CI
   lower bound on the difference is above −0.05.
2. **Cost.** Wilcoxon signed-rank on tokens per solved task and calls per solved
   task, paired by task. Report the **Pareto frontier** of success against cost;
   a single score would hide the trade.
3. **RQ3.** Mixed-effects logistic regression: success ~ surface × model +
   (1 | task). Report the interaction coefficient and its CI.
4. **RQ4.** Paired comparison of `mixed/schema` vs `mixed/prose` on calls and
   tokens; success is a guard (must be non-inferior).
5. **Multiplicity.** Holm–Bonferroni across the three surfaces. Everything else
   is labelled exploratory.
6. **Effect sizes.** Rank-biserial for paired tests, odds ratios for logistic.
   All CIs by bootstrap, 10,000 resamples, clustered by task.
7. **Exclusions.** Sessions that stop by human action, hit the 400-step backstop,
   or error in the harness are reported, not silently dropped; they count as
   failures for the intent-to-treat analysis and are excluded only in a
   per-protocol sensitivity analysis.

## Parameters (fixed before the first run)

```
alpha                0.05 two-sided
power target         0.80
non-inferiority      0.05 absolute (5 percentage points)
repetitions          3 per task per cell
tasks                40 (20 real / 12 build / 8 composed)
max steps            400
temperature          0
context window       131072
compaction           off
seeds                0,1,2 for run order and generation
bootstrap resamples  10000, clustered by task
```

## Threats to validity

- **Benchmark leakage.** SWE-bench-verified is public; a model may have seen the
  patch. Mitigation: report real-tier and synthetic-tier results separately; the
  synthetic tasks are written for this study.
- **Prompt-tuning confound.** Changing the tool surface also changes the
  instruction that describes it. Mitigation: hold the instruction constant and
  only swap the enumeration; publish the exact prompts.
- **Model drift.** Hosted models change under you. Mitigation: pin snapshot IDs,
  record them per run, and re-run 10% of cells at the end to check stability.
- **Seed nondeterminism.** At temperature 0 most providers are near-deterministic
  but not exactly. Mitigation: three runs, report within-task ICC.
- **Harness advantage.** Our harness may simply suit our own tasks. Mitigation:
  the real tier is externally defined; a second harness (opencode) runs 10 tasks
  as a sanity baseline, not as a headline result.
- **Judge-free by design.** Success is a test passing, never an LLM opinion.

## Reproducibility

- Harness and task definitions in-repo, pinned by commit.
- Prompts, tool schemas, seeds and model IDs written to `runs/<cell>/manifest.json`.
- Full transcripts stored per session (JSONL), plus the diff each run produced.
- One command reproduces a cell: `npm run study -- --cells mixed/schema --engines small`.
- A run directory holds `run.json` (events, usage, check output) and the final
  workspace; `study/results/runs.jsonl` is the append-only record the report
  reads.
- Container image with the pinned toolchain; local runs on the same machine for
  the small-model tier.

## Deliverables

1. `docs/research/rist.md` — this plan, kept current.
2. `study/` — standalone harness, task suite, analysis scripts (`study/README.md`).
3. `study/results/` — per-cell summaries and the Pareto plot.
4. A short write-up: 6–8 pages, arXiv, then an agents workshop.
5. A public page: success rate and cost per solved task for each surface, with the
   transcripts downloadable.

## Timeline

| week | work |
| --- | --- |
| 1 | harness flag for tool-surface swapping; usage/call recording; task suite |
| 2 | pilot on 8 tasks, fix variance and harness bugs |
| 3 | full runs, frontier tier |
| 4 | full runs, small-model tier; re-run 10% for stability |
| 5 | analysis, plots, write-up |
| 6 | internal review, release artifact |

## What would falsify the claim

- Success₈ materially below success₂₅ (H1 rejected), or
- no cost difference once step inflation is counted, or
- the interaction runs the other way: small models benefit no more than frontier.

Any of those is a result. The first would say RIST is wrong; the second would say
the optimum is `mixed`, not `rist`; the third would say the "feels dumb" problem
is the model and the harness should stop optimising.
