# ptype

**A local‑first AI cockpit.** Turns plain requests into real work — a project ledger, an agent that writes actual files and commits them to git, and an **MCP server** so other agents can drive it too. Everything runs on your machine; the only network call is whichever model you point it at.

<p align="center">
  <img src="docs/overview.jpg" width="49%" alt="Overview" />
  <img src="docs/timeline.jpg" width="49%" alt="Timeline" />
  <img src="docs/talk.jpg" width="49%" alt="Talk" />
  <img src="docs/requests.jpg" width="49%" alt="Requests" />
  <img src="docs/providers.jpg" width="49%" alt="Providers" />
  <img src="docs/settings.jpg" width="49%" alt="Settings" />
</p>

## What it is

- **A desktop console** (`desktop/`) — a native window (Tauri + React) for the whole thing: overview, timeline, talk, requests, mcps, providers, filesystems, agents.
- **A terminal console** (`controller/`) — the same cockpit as a full‑screen Go TUI (Bubble Tea).
- **A box / engine** (`server/`) — a zero‑dependency Node HTTP server: projects, threads, a change timeline, and an LLM‑backed agent with real tools. Exposes **MCP** over `POST /mcp`.
- **A device OS** (`os/`, `emulator/`) — a tiny state‑driven screen experience (a rainbow mark, a mascot named Pip) that runs in a browser emulator today and ports to a small ESP32‑S3 handheld. *The hardware/firmware isn't in this repo.*

Everything is local. No account, no cloud.

## Quick start

**Use a build** — one line (macOS):

```bash
curl -fsSL https://ptype.app/install | sh
```

**Or with Homebrew** (macOS) — installs it and clears the Gatekeeper warning for you:

```bash
brew install --cask rohanhariharan/ptype/ptype
```

…or grab the latest from [**Releases →**](../../releases/latest).

> **First launch on macOS:** if you installed from the `.dmg`, **right‑click → Open** `ptype` once (the app isn't notarized yet — macOS calls that *unidentified developer*). The one‑line `install` script skips this entirely by clearing the quarantine flag for you.

**From source**

```bash
git clone https://github.com/rohanhariharan/ptype && cd ptype

# 1) the engine (Node 20+)
npm install
npm run build:api          # -> server/dist/server.mjs
node server/dist/server.mjs   # box on :8787

# 2) the desktop console (needs the Rust toolchain)
cd desktop && npm install && npm run tauri dev

# …or the terminal console (needs Go)
cd controller && go build -o ptype . && ./ptype start
```

You'll want a model provider — [**Ollama**](https://ollama.com) by default (e.g. `ollama pull llama3.1:latest`); OpenAI‑ and Anthropic‑compatible endpoints work too.

## The engine

| | |
| --- | --- |
| `GET  /api/health` | liveness |
| `GET  /api/config` · `POST /api/config` | active provider, workspace, MCP url |
| `GET  /api/models` | models the provider offers |
| `GET  /api/device/:key/snapshot` | projects · threads · actions · timeline |
| `POST /api/device/:key/projects` · `…/requests` · `…/run` · `…/query` | create / run the agent / file a seed |
| `GET  /api/lsp` · `POST /api/lsp` | language‑server diagnostics / definition / references / symbols / hover |
| `POST /mcp` | ptype as an MCP server (JSON‑RPC 2.0) |

**Providers:** `ollama` (`/api/chat`), `openai` (OpenAI‑compatible `/v1/chat/completions` — LM Studio, llama.cpp, vLLM, OpenRouter…), `anthropic` (`/v1/messages`). Switch live with no restart.

## MCP — let other agents drive ptype

```bash
# Claude Code
claude mcp add --transport http ptype http://localhost:8787/mcp
```
```jsonc
// opencode (~/.config/opencode/opencode.json)
{ "mcp": { "ptype": { "type": "remote", "url": "http://localhost:8787/mcp" } } }
```
Tools: `list_projects`, `list_requests`, `create_request`, `run_task`, `timeline`, `diagnostics`, `ask`, `get_provider`.

## The agent

Running a task lets the model drive **real tools** inside `~/ptype/<project>/` (override with `PTYPE_HOME`): `write_file` / `read_file` / `list_dir`, `run` (an allowlist of commands, time‑boxed and confined to the workspace), and `test` — whose exit code gates *Done*. It also has **language‑server intelligence** — `diagnostics`, `definition`, `references`, `symbols` and `hover` — backed by a real LSP server (`tsc --lsp` for TypeScript 7, or `typescript-language-server`, `pyright`, `gopls`, `rust-analyzer`, `clangd`; found on `PATH`, override with `PTYPE_LSP`). The language server gets the last word: **any compiler error flags the task**. A tester must pass before a task is done, and the workspace is **committed to git** (real history).

## Repo layout

```
controller/   Go TUI console (Bubble Tea) + embedded engine build
desktop/      Tauri v2 + React desktop console
server/       the engine: ledger, agent, MCP, providers
os/           device OS — a framework-free draw-list (TypeScript)
emulator/     browser emulator for the device OS
```

---

## License

[Apache‑2.0](LICENSE) for everything in this repository.

The **ptype hardware and device firmware are not included** here and remain proprietary; the device OS in this repo is a portable preview.

## M8ven Verification
[![M8ven Score](https://m8ven.ai/badge/mcp/rohanhariharan-ptype-6j1inl?v=9f9505394df332a90e1b25b4e48d361e)](https://m8ven.ai/mcp/rohanhariharan-ptype-6j1inl?s=readme)
