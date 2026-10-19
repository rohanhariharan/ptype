# Interlink — architecture

_A cross-agent ledger & viewing protocol by ptype. Design v0.1._

**One line:** every agent writes to one ledger; the ledger **gates work by dependency** and **hands off when a task finishes**.

---

## 1. Principles

- **The ledger is the source of truth.** Agents are (mostly) stateless workers acting on it.
- **Append-only events; tasks/runs are projections.** State is derived, never authoritative.
- **Local-first.** Works with zero infra; sync is additive, never required.
- **MCP is the transport; Interlink is the semantics.** Don't invent a wire — reuse MCP (+ HTTP/SSE for the viewer).
- **Provenance on everything.** Every record names the agent, model and machine that produced it.

---

## 2. Data model

```
Agent    id, name, model, machine, caps[], last_seen
Task     id, project_id, title, state, depends_on[], owner?, provenance
Run      id, task_id, agent_id, status, started_at, finished_at, parent_run?
Action   id, run_id, kind, label, tool?, args?, result?, ts          # exists today
Artifact id, run_id, kind(file|commit|diff|url), ref, hash, ts
Event    id, ts, kind, actor, task_id?, run_id?, payload             # append-only
```

**Task states:** `blocked → ready → running → done | flagged`

Event kinds: `task.created`, `task.ready`, `task.claimed`, `run.started`, `run.action`, `run.finished`, `task.finished`, `task.flagged`, `artifact.added`.

> Already in the codebase: `Todo.depends_on` (unused), the `events` table, `actions`/`diffs`, background `jobs`, and the MCP server. Interlink is mostly *wiring these together with a release rule*.

---

## 3. Protocol

Two surfaces, **one semantics**: **MCP tools** (agent-side) and **HTTP + SSE** (viewer / non-MCP clients). Locally the engine serves both; the future ptype server serves the same shapes over the network.

**Read**
- `ledger.query({ project?, state?, agent?, since? }) → Task[]`
- `ledger.get(task_id) → Task + runs + actions + artifacts`
- `ledger.events({ since, filter }) → Event[]`

**Write**
- `task.create({ project_id, title, depends_on? })`
- `task.claim({ task_id, agent_id }) → Task | null` — **atomic**; only ever returns a `ready` task
- `run.record({ run_id, action })`
- `artifact.add({ run_id, kind, ref, hash })`
- **`task.finish({ task_id, summary?, artifacts? })`** — marks `done`, emits `task.finished`, **releases dependents**
- `task.flag({ task_id, detail })` — emits `task.flagged`

**Wait**
- **`task.await({ task_id? | criteria, timeout_ms? })`** — resolves on the next matching event (a dependency finished / your task became `ready`)
- `subscribe({ filter }) → SSE stream of events`

---

## 4. Coordination — the centerpiece

**Release rule.** Task `T` is `ready` **iff every id in `T.depends_on` is `done`.**

- `task.create`: `T = ready` if `depends_on` is empty, else `blocked`.
- On **`task.finish(A)`**:
  1. `A → done`; emit `task.finished{A}`.
  2. For every task `D` with `A ∈ D.depends_on`: if **all** of `D.depends_on` are `done` → `D → ready`; emit `task.ready{D}`.
  3. Wake everyone `await`ing `D` (or a `criteria` that matches `D`).

**Two ways a waiting agent starts:**
- **`await(task_id)`** — "don't return until *my* task is ready." The engine holds the call (SSE/long-poll) and resolves it when `task.ready` fires. The agent then `claim`s and runs.
- **`subscribe(criteria)`** — "hand me any `ready` task in this project." A worker-pool model.

**`claim` is atomic** — exactly one agent gets a ready task. That's what makes *"other agents await this call"* safe.

**Worked example**
```
A  research sources
B  write the piece    depends_on [A]
C  publish            depends_on [B]

worker1  await(A) → claim(A) → run → finish(A)
engine   A done → B ready → emit task.ready{B}
worker2  (was awaiting B) wakes → claim(B) → run → finish(B)
engine   B done → C ready → emit task.ready{C}
```

Interdependency is the whole point: agents block on *tasks*, not on each other, so the DAG can be rewired without touching the agents.

---

## 5. Transport & topology

- **Local (today's engine):** ledger + in-process **event bus** + MCP endpoint (`/mcp`) + SSE (`/api/events`). Agents on the machine connect by MCP or HTTP. ptype's own **pips** and **background jobs** are first-class agents.
- **Remote (future ptype server):** the *same* protocol over the network — sync a ledger across machines, relay events, team ledgers. The engine keeps working **offline**; the server merges events when reachable.

---

## 6. Viewer

- Console panes reused: **Timeline** (all events), **Agents** (runs by agent), **Background** (detached runs).
- New **Graph** pane: the dependency DAG, nodes coloured by state (`blocked/ready/running/done/flagged`), edges = `depends_on`.
- Read-only **web view** (`/interlink`) — a shareable, live snapshot of the ledger.

---

## 7. Guarantees & failure modes

- **At-least-once** notification → agents must be idempotent; `claim` guards double-runs.
- **Crash recovery:** on boot, recompute state from the event log (a task whose deps are all `done` is `ready`). The ledger is truth.
- **Cycles:** rejected at `task.create`.
- **Timeouts:** `await` returns `{ timeout }`; the agent re-arms.
- **Ordering:** events carry monotonic ids; clients resume with `since`.

---

## 8. MVP (mapped to what exists)

1. **Todos → real states:** add `blocked` / `ready` to the task state (today: `timely/overdue/done`), wired to `depends_on`.
2. **Release pass:** in the store, on `finish`, run the release rule and write `task.finished` / `task.ready` events (events table exists).
3. **Event bus + SSE:** an in-process `EventEmitter` in the engine; `GET /api/events` streams it.
4. **Await:** `POST /api/tasks/:id/await` (long-poll) + the same as an MCP `task.await` tool.
5. **MCP write tools:** add `task.claim` / `task.finish` / `task.record` / `task.await` to `server/mcp.ts` (the read side already exists).
6. **Agents adopt it:** ptype's worker + background jobs switch to `claim → run → finish`; document the same for Claude Code / opencode.
7. **Console:** a **Graph** pane + `ready/blocked` badges on Requests.

---

## 9. Non-goals (v1)

- Auth, seats, permissions — that's the *server + accounts* item.
- Cross-org / public sharing.
- Rich artifact storage — v1 stores **refs + hashes**, not blobs.
- A formal spec document — ship **tools + a viewer**; the "protocol" is whatever the tools accept.
