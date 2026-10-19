import { useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { progress, relTime } from "../lib/useEngine";
import type { Section } from "../lib/types";

/** The glyph language from the old site: ◆ filed · ▶ started · {} wrote · ✓ passed · ⏺ committed. */
const KIND_ICON: Record<string, string> = {
  project: "◆",
  seed: "◆",
  request: "◆",
  task: "◆",
  run: "▶",
  pip: "▶",
  agent: "▶",
  job: "▶",
  mesh: "▶",
  retry: "▶",
  write: "{}",
  diff: "{}",
  commit: "⏺",
  done: "✓",
  flag: "✕",
  provider: "◈",
  mcp: "❖",
  plugin: "⬢",
  voice: "◉",
  auth: "◇",
  system: "◇",
  message: "✉",
};
const KIND_COLOR: Record<string, string> = {
  project: "var(--r4)",
  seed: "var(--r4)",
  request: "var(--r1)",
  task: "var(--r1)",
  run: "var(--r5)",
  pip: "var(--r5)",
  agent: "var(--r5)",
  commit: "var(--r2)",
  done: "var(--r3)",
  flag: "var(--ember)",
  provider: "var(--r5)",
  mcp: "var(--r5)",
  plugin: "var(--r4)",
  voice: "var(--r3)",
  auth: "var(--r5)",
  system: "var(--r4)",
  message: "var(--r4)",
};

function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function Overview({ engine, go }: { engine: EngineState; go: (s: Section) => void }) {
  const { snapshot } = engine;
  const projects = snapshot?.projects ?? [];
  const events = snapshot?.events ?? [];
  const [sel, setSel] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const allTodos = projects.flatMap((p) => p.todos);
  const { done, total, pct } = progress(allTodos);
  const lastEvent = events[events.length - 1];

  const recent = events.slice(-14);
  const active = sel == null ? recent[recent.length - 1] : recent.find((e) => e.id === sel);

  async function clearAll() {
    await api.clearAll().catch(() => {});
    setConfirmClear(false);
    engine.refresh();
  }

  return (
    <div className="page-inner stack">
      <h1 className="page-title">Overview</h1>

      <section className="stack">
        <div className="grid-3">
          <Stat k="projects" v={String(projects.length)} sub={`${total} task${total === 1 ? "" : "s"}`} />
          <Stat k="tasks complete" v={`${done}/${total}`} sub={total ? `${pct}% done` : "nothing yet"} />
          <Stat k="timeline" v={String(events.length)} sub={lastEvent ? relTime(lastEvent.ts) : "quiet"} />
        </div>
      </section>

      <section className="stack">
        <div className="toolbar">
          <h2 className="rainbow-text" style={{ fontSize: 24 }}>Projects</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn btn-sm" onClick={() => go("requests")}>All requests →</button>
          <button className="btn btn-sm" onClick={() => setConfirmClear(true)} disabled={projects.length === 0}>
            Clear all
          </button>
        </div>
        {projects.length === 0 ? (
          <div className="panel empty">No projects yet. Ask Pip to create one in <b>Talk</b>.</div>
        ) : (
          <div className="rows">
            {projects.map((p) => {
              const pr = progress(p.todos);
              return (
                <div key={p.id} className="panel hover pad" style={{ display: "grid", gap: 10 }}>
                  <div className="toolbar" style={{ gap: 10 }}>
                    <span className="hash">{p.code || p.id.slice(0, 6)}</span>
                    <b style={{ fontSize: 15 }}>{p.title}</b>
                    <span className="spacer" style={{ flex: 1 }} />
                    <span className="muted" style={{ fontSize: 12.5 }}>{pr.done}/{pr.total}</span>
                  </div>
                  {p.description ? <p className="muted" style={{ fontSize: 13.5 }}>{p.description}</p> : null}
                  <div className="bar"><i style={{ width: `${pr.pct}%` }} /></div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="stack">
        <div className="toolbar">
          <h2 className="rainbow-text" style={{ fontSize: 24 }}>Timeline</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <span className="muted" style={{ fontSize: 12.5 }}>{events.length} events</span>
        </div>
        {events.length === 0 ? (
          <div className="panel empty">No events yet — the timeline fills as work happens.</div>
        ) : (
          <>
            <div className="panel pad timeline">
              <div className="tl-scroll">
                <div className="tl-track">
                  <div className="tl-line" />
                  <div className="tl-items" style={{ gridAutoColumns: "minmax(64px, 1fr)" }}>
                    {recent.map((e) => (
                      <div className="tl-item" key={e.id}>
                        <button
                          className="tl-node"
                          style={{ ["--k" as string]: KIND_COLOR[e.kind] ?? "var(--r4)", background: "none", border: 0, cursor: "pointer" }}
                          onClick={() => setSel(e.id)}
                          title={e.title}
                        >
                          {KIND_ICON[e.kind] ?? "•"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              {active ? (
                <div className="tl-card" style={{ maxWidth: 520, margin: "14px auto 0" }}>
                  <div className="l">{active.title}</div>
                  {active.detail ? <div className="d">{active.detail}</div> : null}
                  <div className="w">{active.kind} · {relTime(active.ts)}</div>
                </div>
              ) : null}
            </div>

            <div className="rows">
              {[...events].reverse().slice(0, 60).map((e) => (
                <div className="rowline" key={e.id} style={{ alignItems: "flex-start" }}>
                  <span
                    className="mono"
                    style={{ color: KIND_COLOR[e.kind] ?? "var(--muted)", fontSize: 16, width: 22, textAlign: "center", lineHeight: "1.2" }}
                  >
                    {KIND_ICON[e.kind] ?? "•"}
                  </span>
                  <div className="grow">
                    <div className="faint" style={{ fontSize: 11, marginBottom: 2 }}>{clock(e.ts)}</div>
                    <div className="t">{e.title}</div>
                    {e.detail ? <div className="d">{e.detail}</div> : null}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {confirmClear ? (
        <div className="modal-backdrop" onClick={() => setConfirmClear(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Clear all projects?</h3>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.6 }}>
                This removes every project, task and the timeline on this machine. It can&apos;t be undone.
              </p>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
                <button className="btn" onClick={() => setConfirmClear(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary" onClick={() => void clearAll()}>
                  Clear everything
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Stat({ k, v, sub }: { k: string; v: string; sub: string }) {
  return (
    <div className="panel pad" style={{ display: "grid", gap: 4 }}>
      <div className="kicker">{k}</div>
      <div className="stat-v">{v}</div>
      <div className="faint" style={{ fontSize: 12.5 }}>{sub}</div>
    </div>
  );
}
