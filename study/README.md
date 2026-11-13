# RIST study harness

A headless, standalone measurement of one question: **does the size of the tool
surface change what a coding agent can do, and what it costs?**

Nothing here belongs to the app. There are no projects, no database, no chat
heuristics and no engine: a task is a directory of files, the agent is a model in
a loop, and success is the task's own check exiting zero. The only difference
between cells is which tools the model can see.

Plan and hypotheses: [`docs/research/rist.md`](../docs/research/rist.md).

## Cells

| cell | tools | what it is |
| --- | --- | --- |
| `full` | **25** | a conventional granular harness: `read_file`, `read_lines`, `list_dir`, `tree`, `write_file`, `write_files`, `edit`, `edit_many`, `grep`, `glob`, `run`, `run_background`, `kill_process`, `check_ui`, `web_search`, `web_fetch`, `delegate`, `wait_agents`, `ask_user`, `plan`, `serve`, `remember`, `memory_read`, `diagnostics`, `finish` |
| `mixed/schema` | **12** | the eight primitives plus four macros as callable tools: `plan`, `serve`, `check_ui`, `remember` |
| `mixed/prose` | **8** | the eight primitives; the same four macros taught as sentences in the system prompt (RQ4's other arm) |
| `rist` | **8** | the eight primitives and nothing else |

The eight primitives are **read, write, edit, run, find, fetch, delegate, ask**.
One tool per family: reading a file and listing a directory are both `read`;
grep and glob are both `find`; web search and reading a page are both `fetch`.

Measured, not estimated — `node study/run.mjs --dry` prints the live numbers:

```
full           25 tools · 7,734 schema chars · 402 prompt chars
mixed/schema   12 tools · 4,177 schema chars · 402 prompt chars
mixed/prose     8 tools · 3,148 schema chars · 801 prompt chars
rist            8 tools · 3,148 schema chars · 402 prompt chars
```

## Running it

```sh
node study/run.mjs --dry                        # the matrix, tasks and surfaces
node study/run.mjs --engines small --seeds 0    # pilot on the local model
node study/run.mjs --cells full,rist --tasks js-sum,validation --jobs 4
node study/analyze.mjs                          # results/summary.md
```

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
Wilcoxon signed-rank on per-task tokens, and the non-inferiority verdict against
the pre-registered −5 point margin. The headline is the Pareto frontier of
success against cost per solved task.

## Held constant

Identical across cells: the base system prompt, the task text, temperature 0, the
6 KB tool-result cap, the step cap from the manifest, the repeat guard (an
identical call with an unchanged workspace is refused; the third one stops the
run), one repair attempt when a model prints a tool object as prose, and the
model itself. The treatment is the tool list — and, for `mixed/prose` only, the
four macro sentences.

## Deliberate limits

- **Native tool calling only.** A model that cannot use a function interface is
  measured as unable, not rescued with a text protocol.
- **No MCP, no skills, no memory tools beyond `remember`.** The study is about a
  file-and-shell surface; external services would add a second variable.
- **Delegation is one level.** A child gets the same surface minus `delegate`.
- **`finish` exists only in `full` and `mixed/schema`.** In the eight-primitive
  cells the loop ends the way it starts: when the model stops calling tools.
- **The local tier's window is `numCtx`, not 131 072.** Recorded per run rather
  than pretended.
- **The `full` surface is a conventional 25-tool harness, not the app's exact
  registry.** It keeps the count and the shape the plan pre-registered without
  importing anything the app owns.

## Pilot

One seed, the eight tasks, `gpt-oss:120b-cloud`: `full` 7/8, `mixed/schema` 7/8,
`mixed/prose` 7/8, `rist` 8/8. That is a smoke test, not a result — the
pre-registered design is three seeds, and one provider 500 is visible in the
record as a failure rather than hidden.

The pilot already found two harness bugs worth having: an edit containing `$`
was mangled because `String.replace` read `$$` as a replacement pattern, and an
identical re-read after a successful edit was mistaken for a loop. Both are
fixed; neither is a property of any cell.

## Layout

```
study/
  run.mjs              matrix, workspace, run, check, record
  analyze.mjs          statistics and the report
  config.json          engines and run parameters
  lib/tools.mjs        the 25 tools, the 8 primitives, the 4 macros, the surfaces
  lib/model.mjs        OpenAI-compatible, Anthropic, Ollama chat with tools
  lib/agent.mjs        the loop (identical in every cell)
  tasks/<tier>/<id>/   task.json + files/
  runs/, results/      generated, git-ignored
```
