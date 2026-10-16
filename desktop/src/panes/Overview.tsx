import type { EngineState } from "../lib/useEngine";
import { progress, relTime } from "../lib/useEngine";
import type { Section } from "../lib/types";

export default function Overview({ engine, go }: { engine: EngineState; go: (s: Section) => void }) {
  const { snapshot } = engine;
  const projects = snapshot?.projects ?? [];
  const events = snapshot?.events ?? [];

  const allTodos = projects.flatMap((p) => p.todos);
  const { done, total, pct } = progress(allTodos);
  const lastEvent = events[events.length - 1];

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
