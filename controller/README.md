# ptype

**Your terminal cockpit for getting real work done with an AI — all local.**

ptype is a full-screen terminal app (Go · Bubble Tea) that turns plain requests
into real work. It keeps a project ledger, runs an AI agent that **writes actual
files and commits them to git** in a workspace on your disk, streams model chat,
manages multiple model providers, and exposes itself over **MCP** so other agents
can drive it too.

No hardware. No cloud account. No "box" to buy.

---

## What it actually does

- **Projects & requests** — a real ledger. Requests (tasks) split into *pending*
  and *completed*; progress is derived from task state, never asked for.
- **A real agent** — press `enter` on a task and the model drives real tools in
  the workspace: it writes files, reads them back, runs allowlisted commands, and
  a **tester** must pass before the task is done. Every task is committed to **git**.
- **Chat that knows your work** — the `talk` tab answers questions grounded in your
  live projects, and can file new requests from plain language.
- **Multi-provider models** — Ollama, any OpenAI-compatible endpoint (LM Studio,
  llama.cpp, vLLM, OpenRouter…), and Anthropic. Switch provider or model live.
- **MCP server** — ptype exposes tools (`list_projects`, `create_request`,
  `run_task`, `timeline`, `ask`, …) so Claude Code, opencode or Codex can drive it.
- **A timeline** — every change the device and the agent made, as a graphical axis.
- **Everything stays on your machine** — a local SQLite ledger, a workspace at
  `~/ptype/`, and local git repos. Your data doesn't leave the computer.

---

## Do I need a "ptype box"?

**No.** ptype once imagined a little handheld device; the console doesn't need one,
and there's nothing to buy. The only moving parts are:

1. **the ptype console** — this app.
2. **the local engine** — a tiny server, started with one command, that holds the
   ledger and runs the agent.
3. **a model** — Ollama by default, or any OpenAI-compatible / Anthropic endpoint.

The console is the product. If the engine isn't running yet, the console still
opens and you can manage your **providers, MCPs, filesystems and agents**; start
the engine and **projects, requests, chat and the agent** come alive.

---

## Install

**macOS** — download `ptype-<version>.dmg`, drag **ptype** into Applications,
launch it (it opens a Terminal running the console).

**Windows** — download `ptype-windows-<version>.zip`, run `ptype.exe`.

**From source**

```bash
git clone https://github.com/<you>/ptype && cd ptype
go build -o ptype . && ./ptype
```

---

## Run it

**One command does everything** — it starts Ollama and the ptype engine (bundled
inside the binary), then opens the console:

```bash
ptype start
```

Or run the pieces yourself:

```bash
ollama serve       # the model provider
ptype              # the console (starts the engine if needed)
```

It connects to `http://localhost:8787` by default; override with
`--api http://host:8787` or `PTYPE_API=…`.

---

## Keys

```
1-8 / tab     switch section
↑ ↓           move selection
← →           step the timeline
enter         act (run agent · expand · set active · switch model)
R             run all pending tasks
a             add (project · request · mcp · provider · filesystem · agent)
d             delete
space         enable / disable
m             pick a model (providers tab)
r             refresh        ctrl-r   clear all projects & tasks        q   quit
```

## Sections

- **overview** — device info, project progress, expandable connections tree
- **timeline** — every change the agent made; step through with ← →
- **talk** — ask about your projects; create tasks by asking; streams from the model
- **requests** — tasks in pending / completed; `enter` runs the agent
- **mcps · providers · filesystems · agents** — manage the engine's connections

Providers: `ollama`, `openai` (compatible: LM Studio, llama.cpp, vLLM, OpenRouter),
`anthropic`. Switch any time; the engine follows.

Config lives at `~/.config/ptype/config.json`.

## Releases

`make dmg` builds a macOS `.app` + `.dmg`; `make exe` cross-compiles the Windows
`.exe` (zipped). Pushing a `v*` tag builds both on GitHub Actions and attaches
them to a release.
