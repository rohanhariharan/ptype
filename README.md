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

## Download

This repository hosts **downloads only** — source is not published here.

Grab the latest build from [**Releases →**](../../releases/latest)

- **macOS** (Apple Silicon): `ptype-<version>.dmg`
- **Windows**: `ptype-windows-<version>.zip`

You'll also want a model provider — **[Ollama](https://ollama.com)** is the
default (e.g. `ollama pull llama3.1:latest`); OpenAI- and Anthropic-compatible
providers are supported too. The console installs as the `ptype` command.

---

## Overview

The **ptype desktop console** — the same local-first cockpit (projects, a
file-writing agent, multi-provider models, the MCP server) as a real window,
styled to match the site.

<p align="center">
  <img src="docs/overview.jpg" width="49%" alt="Overview" />
  <img src="docs/timeline.jpg" width="49%" alt="Timeline" />
  <img src="docs/talk.jpg" width="49%" alt="Talk" />
  <img src="docs/requests.jpg" width="49%" alt="Requests" />
  <img src="docs/providers.jpg" width="49%" alt="Providers" />
  <img src="docs/settings.jpg" width="49%" alt="Settings" />
</p>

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
GET  /api/device/:key/snapshot   → projects · threads · actions · timeline events
POST /api/device/:key/projects   → create a project { title, dueHours, bufferHours }
POST /api/device/:key/requests   → create request(s) { title, project_id? }
POST /api/device/:key/query      → file a seed { kind, content, project_id? }
POST /api/device/:key/run        → run the agent on a task { todoId }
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
workspace (`~/ptype/<project>/`, override with `PTYPE_HOME`):

- `write_file` / `write_files` — real files, any extension
- `read_file`, `list_dir`
- `run` — allowlisted commands (`node`, `python3`, `ls`, `cat`, `grep`, `git`, …),
  time-boxed, confined to the workspace
- `test` — a real command whose exit code gates *Done*
- `finish`

Every step is recorded as an action; a **tester** must pass before the task
moves to `done`, and the workspace is **committed to git** (real history).

---

## MCP — let other agents drive ptype

The box exposes an MCP server at `POST /mcp` with tools:
`list_projects`, `list_requests`, `create_request`, `run_task`, `timeline`,
`ask`, `get_provider`.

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

## The device

A 480×480 square device with a push-to-talk button and Pip: glanceable project
cards, a rainbow mark that reflects state (idle · listening · brainstorming ·
working), and voice capture that files a seed into whichever project you're on.
The OS core is framework-free TypeScript that emits a draw-list; it runs in a web
emulator in development and ports to ESP32-S3 firmware.

---

## License

**ptype Personal Use License** — personal, noncommercial use only. You may not
use it to make money, and you may not redistribute it in exchange for money.
See [LICENSE](LICENSE). Commercial use and distribution for money require a
separate license.
