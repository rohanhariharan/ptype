# ptype

**A pocket AI you can talk to, and a console to run it.**

ptype is three things that fit together:

- **A device OS** — a tiny, state-driven screen experience (rainbow mark, a little
  fire mascot named Pip, glanceable project cards) meant for a cheap ESP32-S3
  handheld. Runs in a browser emulator today; ports to firmware tomorrow.
- **A box** — a local Node server that does the real work: a project ledger in
  SQLite, an LLM-backed agent with real tools, real git history, and an **MCP
  server** so other agents can drive it.
- **A console** — a full-screen Go TUI (Bubble Tea) to manage the whole thing:
  projects, tasks, providers, models, MCPs, filesystems, agents, and a change
  timeline.

Everything is local. The only network dependency is whichever model provider you
choose (Ollama by default).

---

## Quick start

Prerequisites: **Node 20+**, **Go 1.24+**, and **[Ollama](https://ollama.com)**.

```bash
git clone <this repo> && cd dot
ollama pull llama3.1:latest     # or gemma3:1b for something lighter

npm install
npm run api                     # start the box  → http://localhost:8787
cd controller && go build -o ptype . && ./ptype
```

That's it — the console connects to the box and you're in.

---

## The console

A three-pane TUI: a **sections** sidebar, a **content** pane, and an **inspector**.

| Section | What it does |
| --- | --- |
| **overview** | device info, project progress bars, a live **timeline** preview, and an expandable **connections** tree |
| **timeline** | every change the device and the agent made, as a graphical axis |
| **talk** | ask anything about your projects; create tasks by asking; streams from the model |
| **requests** | tasks split into **pending** and **completed**; press `enter` to run the agent |
| **mcps · providers · filesystems · agents** | manage the box's connections |

**Keys**

```
1-8 / tab     switch section
↑ ↓           move selection
← →           step the timeline
enter         act (run agent · expand · set active · switch model)
R             run all pending tasks
a             add (project · request · mcp · provider · …) — opens a modal
d             delete
space         enable / disable
m             pick a model (on the providers tab)
r             refresh        ctrl-r   clear all projects & tasks        q   quit
```

---

## The box (server)

`server/` is a zero-dependency Node HTTP server.

```
GET  /api/health
GET  /api/config                 → active provider, workspace, mcp url
POST /api/config                 → switch provider { kind, baseUrl, model, apiKey }
GET  /api/models                 → models the active provider offers
GET  /api/billing                → plans, licence state and the capabilities it unlocks
PUT  /api/billing/license        → verify a key offline and store it { key }
DELETE /api/billing/license      → forget the key
GET  /api/device/:key/snapshot   → projects · threads · actions · timeline events
POST /api/device/:key/projects   → create a project { title, dueHours, bufferHours }
POST /api/device/:key/requests   → create request(s) { title, project_id? }
POST /api/device/:key/query      → file a seed { kind, content, project_id? }
POST /api/device/:key/run        → run the agent on a task { todoId }
POST /api/projects/open          → open a repo in an isolated worktree { path, mode? }
GET/POST /api/projects/:id/commands → detect the repo's own commands
GET/POST /api/skills, GET/PUT/DELETE /api/skills/:id → reusable skills
GET/POST/DELETE /api/projects/:id/serve → background dev server
POST /api/servers                → every managed dev server and its log
POST /mcp                        → ptype as an MCP server (JSON-RPC 2.0)
```

### Providers

The box speaks three provider protocols and switches live:

| kind | protocol |
| --- | --- |
| `ollama` | native `/api/chat` + `/api/tags` |
| `openai` | OpenAI-compatible `/v1/chat/completions` (LM Studio, llama.cpp, vLLM, OpenRouter, OpenAI…) |
| `anthropic` | Anthropic Messages API `/v1/messages` |

Set the active one from the console (providers tab → `enter`, or `m` to pick a
model), or via `POST /api/config`.

### The agent

When you run a task, the model drives **real tools** inside the project
workspace. A new project lives at `~/ptype/<project>/` (override with
`PTYPE_HOME`). **Open a repo** instead and Typecode creates an isolated git
worktree at `~/ptype/repos/<repo>-<hash>` on a `typecode/<slug>` branch, so the
person's own checkout, branch and uncommitted changes are untouched.

- `write_file` / `write_files` — real files, any extension
- `read_file`, `list_dir`
- `run` — a real shell in the workspace: pipes, `&&`, package managers, git,
  builds and tests, time-boxed (120 s default). A few irreversible system
  commands (sudo, `rm -rf /`, disk erase, shutdown) are blocked.
- `serve` / `serve_stop` — a background dev server (`npm run dev`, Vite, Next,
  `cargo run`, `go run`), its log, and the localhost URL as a browser tab.
- `check_ui` — open a page in headless Chrome at 390 and 1440, screenshot it,
  and report console errors, overflow, broken images, missing viewport meta and
  markup/CSS class drift. It writes a visual report under `~/.config/ptype/checks/`
  (never inside the repo) and opens it as a browser tab.
- `checkpoint` — save a long task's progress and next step; a later run resumes
  from it instead of starting over.
- `mcp__<server>__<tool>` — every external MCP tool, in the worker too.
- `diagnostics` — **real compiler errors** straight from a language server
- `definition`, `references`, `symbols`, `hover` — jump to and inspect real code
- `test` — a real command whose exit code gates *Done*
- `finish`

Tool loops use the provider's **native function tools** when it supports them
(OpenAI-compatible endpoints and Ollama). A provider that rejects tools once is
not asked again for that model; the loop falls back to the one-JSON-object
contract, so every provider keeps working.

Typecode detects the repository's own commands from its manifests and
lockfiles (npm/pnpm/yarn/bun, Cargo, Go, Python, Make, just, Gradle/Maven) and
stores `install`, `test`, `build`, `lint` and `dev` per project. The worker is
told to use those, and the gate runs the project's `test` command.

The worker is no longer capped at twelve steps: it gets **40 steps and 5
attempts** by default (`PTYPE_MAX_STEPS`, `PTYPE_MAX_ATTEMPTS`,
`PTYPE_HISTORY`, `PTYPE_TEST_TIMEOUT`), with a checkpoint at the step ceiling.

Language intelligence comes from a real **language server** (LSP): ptype speaks
JSON-RPC to `tsc --lsp` (TypeScript 7) or `typescript-language-server`,
`pyright`, `gopls`, `rust-analyzer` or `clangd`, chosen by file type and found on
`PATH` (override with `PTYPE_LSP`). After the agent writes code, the server's
diagnostics are the last word — any compiler error flags the task.

Every step is recorded as an action; the **verification gate** must pass before the task
moves to `done`, and the workspace is **committed to git** (real history).

### Project conventions

The worker and Talk both read a repository's own instructions before working:

- `AGENTS.md`
- `CLAUDE.md`
- `.cursorrules`
- `.github/copilot-instructions.md`
- `.typecode/rules.md`

They are capped at 8,000 characters and injected into the prompt, so commands,
style rules and "never do this here" notes survive across sessions. In Talk they
apply only when the request names the project; the worker always gets the rules
for the project it is editing.

### Check summaries

When a `run` command looks like a test, build, lint or typecheck, the first line
of its result becomes a compact verdict instead of the working directory:

```
1 failed, 11 passed, first at src/App.test.jsx:12:5
build passed
1 type error, first at src/app.ts:41:7
```

That line is what the worklog shows, and what the worker sees first. The full
command output stays underneath and in the hover preview.

### Changes and rewind

Every file write is recorded with its full before/after snapshot. The **Changes**
tab lists those writes per project, with a side-by-side diff and three ways back:

- **Revert file** — restore that file to the version before the selected write,
  including any later edits to the same file.
- **Rewind to here** — undo every recorded write from that point onward, across
  all files.
- **Rewind all** — restore the project to the state before its first recorded write.

Snapshots are capped at 1 MB per side; larger writes are review-only. Rewind is
refused while a run is writing to the project. The newest 500 writes per project
are kept.

### Connectors

The Connectors tab posts to Slack, Discord, Email or any HTTPS webhook.

- Slack: create an incoming webhook and paste its URL.
- Discord: create a channel webhook and paste its URL.
- Email: send through your own SMTP server, with host, port, TLS, user, password, from and to. Add an IMAP host to let Pip read the mailbox (read-only); Gmail defaults to `imap.gmail.com:993`.
- Webhook: any endpoint that accepts a JSON POST.

Connectors can subscribe to **run finished** and **run failed** notifications.
The agent can also post explicitly with the `connector_send` tool. Webhook
messages carry `{source: "typecode", connector, text}`.

### Chats per project

Every project keeps its chats in a `chats/` folder at the project root, one
markdown log per conversation. The folder is added to `.git/info/exclude`, so
chat logs are never committed.

In a project-bound Talk tab:

- `/chats` opens a searchable chat browser, grouped by date
- new chats are named by Pip from the first exchange, and can be renamed in place
- `/chats 2` opens the second one directly
- `/chats new` starts a fresh chat

Each project also gets a stable, randomized icon in the tab bar, so project chats
are distinguishable at a glance.

The log is written after each completed turn and includes the user and Pip text.

---

### Skills

Typecode ships with two built-in skills:

- **frontend** — responsive layout, type and spacing, motion, accessibility and the visual QA checks.
- **backend** — API contracts, validation, data modelling, auth, migrations, tests and observability.

A skill is reusable working instruction, not a new worker. The worker auto-loads the matching skill for a task and can load others with `load_skill`; Talk can call `load_skill` too.

Add your own three ways:

1. **Skills tab** in the app → **New skill**.
2. **On disk** — put a markdown file in `~/.config/ptype/skills/<id>.md`:

```markdown
---
name: Accessibility review
description: Check keyboard, focus and contrast.
triggers: accessibility, a11y, keyboard
---
Inspect labels, focus order, contrast and reduced-motion paths.
```

3. **HTTP** — `POST /api/skills` with `{ name, description, triggers, body }`.

Set `PTYPE_SKILLS_DIR` to use a different folder.

## MCP — let other agents drive ptype

The box exposes an MCP server at `POST /mcp` with tools:
`list_projects`, `list_requests`, `create_request`, `run_task`, `timeline`,
`diagnostics`, `ask`, `get_provider`.

```bash
# Claude Code
claude mcp add --transport http ptype http://localhost:8787/mcp

# opencode  (~/.config/opencode/opencode.json)
{ "mcp": { "ptype": { "type": "remote", "url": "http://localhost:8787/mcp" } } }

# Codex
[mcp_servers.ptype]
url = "http://localhost:8787/mcp"
```

---

## The device (emulator)

```bash
npm run emulate     # builds + serves the web emulator at http://localhost:4173/emulator/
```

The OS core (`os/`) is framework-free TypeScript that emits a draw-list; the
emulator renders it to a canvas. It has its own tests and a browser demo — a
480×480 square device with a push-to-talk button and Pip.

---

## Layout

```
os/          device OS core (framework-free TS: state machine + draw-list)
emulator/    web device emulator (canvas, PTT, fake/real API)
server/      the box: store, agent, tools, workspace, llm, mcp, http
controller/  the Go console (Bubble Tea TUI)
tui/         a small Node shell companion (npm run tui)
tests/       Playwright test suite
brand/       brand assets
```

The agent writes to `~/ptype/<project>/` for new work, or to an isolated
worktree when a project was opened from a real repository. It keeps its own git
history there.

---

## Development

```bash
npm run build        # bundle the emulator
npm run build:api    # bundle the box
npm run build:tui    # bundle the node companion
npm test             # full Playwright suite (starts box + static server)
cd controller && go test ./...
```

---

## Releases

Push a `v*` tag (or run the **release** workflow manually) to build Typecode for
macOS Apple silicon, macOS Intel, Windows x64, Linux x64 and Linux arm64. The
workflow publishes every installer to the website repo (`ptypeai`) and rebuilds
the site and download manifest. It requires the `RELEASE_TOKEN` repository
secret. Normal pushes and pull requests run the **ci** workflow.

---

## License

**ptype Personal Use License** — personal, noncommercial use only. You may not
use it to make money, and you may not redistribute it in exchange for money.
See [LICENSE](LICENSE). Commercial use and distribution for money require a
separate license.
