# RIST study harness

A headless, standalone measurement of one question: **does the size of the tool
surface change what a coding agent can do, and what it costs?**

Nothing here belongs to the app. There are no projects, no database, no chat
heuristics and no engine: a task is a directory of files, the agent is a model in
a loop, and success is the task's own check exiting zero. The only difference
between cells is which tools the model can see.

Plan and hypotheses: [`docs/research/rist.md`](../docs/research/rist.md).

## The RISC-V cut

The surface is built the way a reduced instruction set is: a small orthogonal
base, optional extensions, and macros that are not instructions at all.

| group | tools | why it is there |
| --- | --- | --- |
| **base** | `read`, `write`, `edit`, `run`, `ask` | one per effect: load, store, masked store, execute, trap to the person |
| **+find** | `find` | search inside files, or list paths — decided by the arguments, never a mode |
| **+net** | `fetch` | web search, or one page as text |
| **+agents** | `delegate` | a child agent, synchronous: the parent waits |
| **pseudo** | `plan`, `serve`, `check_ui`, `remember` | fixed sequences, never part of the base |

Four rules make it a RISC cut rather than just a short list:

1. **Broaden across objects, stay specific across effects.** File vs directory is
   one verb; read vs write vs edit vs run is four, because the permission gate
   and the failure modes differ.
2. **No modes.** A mode string is a decision the model can only get wrong.
   `read` infers file-or-directory from the path; `fetch` infer search-or-page
   from the field; `find` infers content-or-path from `pattern` vs `glob`.
3. **Extensions are separate and explicit.** `+find` buys nothing but search;
   it does not imply `+net` or `+agents`. Each one is a cost you can decline.
4. **Macros are pseudo-instructions.** `plan`, `serve`, `check_ui` and
   `remember` expand to base sequences. They may be callable tools for the human,
   or sentences for the model, but they are never part of the ISA.

The privilege-ring idea maps too: reads and questions sit at the least privilege,
writes and execution above them, network and delegation above that. A gate keyed
by ring needs three rules instead of one per tool.

## Cells

| cell | tools | schema chars | what it is |
| --- | --- | --- | --- |
| `base` | 5 | 1,893 | the base ISA alone |
| `base+find` | 6 | 2,443 | base + search |
| `base+find+net` | 7 | 2,772 | base + search + web |
| `rist` | 8 | 3,099 | base + all three extensions |
| `mixed/schema` | 12 | 4,128 | `rist` + the four macros as callable tools |
| `mixed/prose` | 8 | 3,099 (+898 prompt) | `rist` + the four macros as sentences |
| `full` | 25 | 7,666 | a conventional granular harness: `read_file`, `read_lines`, `list_dir`, `tree`, `write_file`, `write_files`, `edit`, `edit_many`, `grep`, `glob`, `run`, `run_background`, `kill_process`, `check_ui`, `web_search`, `web_fetch`, `delegate`, `delete_file`, `ask_user`, `plan`, `serve`, `remember`, `memory_read`, `diagnostics`, `finish` |

Measured, not estimated — `node study/run.mjs --dry` prints the live numbers.

## Running it

```sh
node study/run.mjs --dry                        # the matrix, tasks and surfaces
node study/run.mjs --engines small --seeds 0    # pilot on the local model
node study/run.mjs --cells base,rist --tasks js-sum,validation --jobs 4
npm run study:report                            # summary.md + the evidence report
```

`npm run study:report` runs the analysis and then renders
`docs/research/rist-report.md` from the measured runs. `npm run paper` regenerates
`paper/numbers.tex` and `paper/tables.tex` and compiles the draft PDF.
`npm run study:tables` aggregates every `results/runs-*.jsonl` plus the main
ledger into `results/models.md` and `paper/table-models.tex`, which is how the
32B and 120B rows are compared. Every number in that
report is read from `results/summary.json`, so the prose cannot drift from the
data.

Models live in `study/config.json`:

```json
{
  "engines": {
    "frontier": { "kind": "openai", "url": "https://api.openai.com/v1", "model": "gpt-5.1", "apiKeyEnv": "OPENAI_API_KEY" },
    "small":    { "kind": "ollama", "url": "http://localhost:11434", "model": "llama3.1:latest", "numCtx": 32768 },
    "cloud":    { "kind": "ollama", "url": "http://localhost:11434", "model": "gpt-oss:120b-cloud", "numCtx": 131072 }
  }
}
```

`kind` is `openai` (any OpenAI-compatible endpoint), `anthropic`, or `ollama`
(native, so the context window is a parameter). Keys come from the environment
variable named by `apiKeyEnv`.

A run writes `study/runs/<cell>/<engine>/<task>/seed-<n>/`: `run.json` (metrics,
events, check output), the transcript in the event list, and `work/` (the
final workspace, kept unless `--no-keep`). `study/results/runs.jsonl` is the
append-only record `analyze.mjs` reads.

## Tasks

A task is a directory with `files/` (copied into a fresh workspace, which is
then committed as a git baseline) and `task.json`:

```json
{
  "id": "js-sum",
  "tier": "build",
  "prompt": "The project's test (test.js) fails. Make it pass ...",
  "check": { "cmd": "node --test test.js", "timeoutMs": 60000 },
  "answers": { "which name": "Ada" }
}
```

`answers` is only for `ask`: a headless run has no human, so a question is
answered from the map or with "take a safe default". `success` is exactly
`check.cmd` exiting zero. The runner also commits the result and records the
commit, the changed files and the diffstat as evidence.

The pilot suite is eight tasks: five `build` (a failing unit test, a parser, a
page check, a numeric sort, a Python function) and three `composed` (extract a
function across files, implement validation, fix a deep merge). The same runner
takes the pre-registered tiers unchanged — a `real` task is a repository at a
pinned commit in `files/` with the instance's own test command, and a
`composed` task is anything whose checks need more than one step.

## What is measured

Per session: task success, model calls, prompt and completion tokens, tool steps,
wall time, wrong-tool calls (a name that does not exist), malformed calls
(unparseable or missing required arguments), tool errors, repeated-call stops,
stop reason, and the exact check output.

`analyze.mjs` reports, per cell: success, tokens and calls per solved task,
steps, error rates and median wall time; then, paired by task and seed against
`full`: a task-clustered bootstrap CI on the success difference, exact McNemar,
Wilcoxon signed-rank on per-task tokens (exact for n ≤ 20, normal above), and
the non-inferiority verdict against the pre-registered −5 point margin. The
headline is the Pareto frontier of success against cost per solved task.

## Held constant

Identical across cells: the base system prompt, the task text, temperature 0, the
6 KB tool-result cap, the step cap from the manifest, the repeat guard (an
identical call with an unchanged workspace is refused; the third one stops the
run), one repair attempt when a model prints a tool object as prose, four
attempts at a transient provider error with exponential backoff, and the model
itself. The treatment is the tool list — and, for `mixed/prose` only, the four
macro sentences.

## Deliberate limits

- **Native tool calling only.** A model that cannot use a function interface is
  measured as unable, not rescued with a text protocol.
- **No MCP, no skills, no memory tools beyond `remember`.** The study is about a
  file-and-shell surface; external services would add a second variable.
- **Delegation is one level, and synchronous.** A child gets the same surface
  minus `delegate`; the parent waits, so there is no join instruction.
- **`finish` exists only in `full` and `mixed/schema`.** In the primitive cells
  the loop ends the way it starts: when the model stops calling tools.
- **The local tier's window is `numCtx`, not 131 072.** Recorded per run rather
  than pretended.
- **The medium arm runs locally with thinking disabled.** It is a 30B mixture of
  experts (`qwen3:30b-a3b`) on a 24 GB machine, so its completion tokens measure
  output rather than hidden deliberation, and its wall clock is a laptop rather
  than a datacentre.
- **The `full` surface is a conventional 25-tool harness, not the app's exact
  registry.** It keeps the count and the shape the plan pre-registered without
  importing anything the app owns.

## Pilot

Five cells, eight tasks, one seed, `gpt-oss:120b-cloud` — 40 sessions.

| cell | tools | pass | tokens / solved | calls | steps |
| --- | --- | --- | --- | --- | --- |
| full | 25 | 8/8 | 12,443 | 6.9 | 5.9 |
| base | 5 | 8/8 | **8,390** | 7.3 | 6.3 |
| base+find | 6 | 8/8 | 10,364 | 7.9 | 6.9 |
| base+find+net | 7 | 8/8 | 9,844 | 7.4 | 6.4 |
| rist | 8 | 7/8 | 10,035 | 7.3 | 5.5 |

`base` solved every task `full` did, and was cheaper on all eight: −4,052 tokens
per run, exact Wilcoxon p = 0.008, rank effect −1.00. `rist`'s single failure was
a provider 500, not a task failure. The Pareto frontier is `base`.

That is a smoke test, not a result. Success is at the ceiling (seven tasks pass
everywhere), the seed count is one, and the token difference is a descriptive
effect on eight tasks. What it does say is that the cut is viable: five
instructions covered every task, and the extensions bought cost rather than
success on this suite.

Three harness bugs came out of the pilot, all fixed: an edit containing `$` was
mangled because `String.replace` read `$$` as a replacement pattern; an identical
re-read after a successful edit was mistaken for a loop; and transient provider
500s failed whole runs until retries were added. A fourth lesson was a design
one: an intermediate `full` surface briefly carried `apply_patch`, a second way
to change a file. The model wrote Codex-style patches that `git apply` rejects
and full fell to 3/8. It was replaced with `delete_file` — one effect, no
overlapping instruction.

## Layout

```
study/
  run.mjs              matrix, workspace, run, check, record
  analyze.mjs          statistics, summary.json and summary.md
  report.mjs           the evidence report, generated from summary.json
  config.json          engines and run parameters
  lib/tools.mjs        base ISA, extensions, macros, cells
  lib/model.mjs        OpenAI-compatible, Anthropic, Ollama chat with tools
  lib/agent.mjs        the loop (identical in every cell)
  tasks/<tier>/<id>/   task.json + files/
  runs/, results/      generated, git-ignored
```
