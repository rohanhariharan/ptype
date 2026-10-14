import type { EngineState } from "../lib/useEngine";
import { progress, relTime } from "../lib/useEngine";
import type { Section } from "../lib/types";

export default function Overview({ engine, go }: { engine: EngineState; go: (s: Section) => void }) {
  const { snapshot, config, info, online } = engine;
  const projects = snapshot?.projects ?? [];
  const events = snapshot?.events ?? [];
  const threads = snapshot?.threads ?? [];

  const allTodos = projects.flatMap((p) => p.todos);
  const { done, total, pct } = progress(allTodos);
  const lastEvent = events[events.length - 1];

  const connections: { label: string; detail: string; tab: Section }[] = [
    { label: "MCP server", detail: config?.mcp ?? "—", tab: "mcps" },
    { label: "Model provider", detail: config ? `${config.kind} · ${config.model}` : "—", tab: "providers" },
    { label: "Workspace", detail: config?.workspace ?? "—", tab: "filesystems" },
    { label: "Agent threads", detail: `${threads.length} run${threads.length === 1 ? "" : "s"}`, tab: "agents" },
  ];

  return (
    <div className="page-inner stack">
      <section className="stack">
        <span className="eyebrow">
          <span className="dot" />
          device · {info?.key ?? "dev-demo"}
        </span>
        <div className="grid-3">
          <Stat k="projects" v={String(projects.length)} sub={`${total} task${total === 1 ? "" : "s"}`} />
          <Stat k="tasks complete" v={`${done}/${total}`} sub={total ? `${pct}% done` : "nothing yet"} />
          <Stat k="timeline" v={String(events.length)} sub={lastEvent ? relTime(lastEvent.ts) : "quiet"} />
        </div>
      </section>

      <section className="panel pad stack">
        <div className="toolbar">
          <span className="kicker">engine</span>
          <span className={`pill ${online ? "ok" : "err"}`}>{online ? "online" : "offline"}</span>
          <span className="spacer" style={{ flex: 1 }} />
          <span className="faint mono" style={{ fontSize: 12 }}>{config?.contextLength ? `${config.contextLength}-token context` : ""}</span>
        </div>
        <div className="hr" />
        <dl className="kv">
          <dt>provider</dt>
          <dd>{config ? `${config.kind} · ${config.model}` : "—"}</dd>
          <dt>endpoint</dt>
          <dd className="mono">{config ? `${config.kind}:${config.url}` : "—"}</dd>
          <dt>workspace</dt>
          <dd className="mono">{config?.workspace ?? "—"}</dd>
          <dt>mcp</dt>
          <dd className="mono">{config?.mcp ?? "—"}</dd>
        </dl>
      </section>

      <section className="stack">
        <div className="toolbar">
          <h2 className="rainbow-text" style={{ fontSize: 24 }}>Projects</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn btn-sm" onClick={() => go("requests")}>All requests →</button>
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
        <h2 style={{ fontSize: 24 }}>Connections</h2>
        <div className="grid-2">
          {connections.map((c) => (
            <button
              key={c.label}
              className="panel hover pad"
              style={{ textAlign: "left", cursor: "pointer", border: "1px solid var(--hair)" }}
              onClick={() => go(c.tab)}
            >
              <div className="k kicker" style={{ marginBottom: 6 }}>{c.label}</div>
              <div className="mono" style={{ fontSize: 13, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {c.detail}
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function Stat({ k, v, sub }: { k: string; v: string; sub: string }) {
  return (
    <div className="panel pad" style={{ display: "grid", gap: 4 }}>
      <div className="kicker">{k}</div>
      <div style={{ fontSize: 34, fontWeight: 620, letterSpacing: "-0.03em", lineHeight: 1 }}>{v}</div>
      <div className="faint" style={{ fontSize: 12.5 }}>{sub}</div>
    </div>
  );
}
