import { useState } from "react";
import type { EngineState } from "../lib/useEngine";
import { projectFor } from "../lib/useEngine";
import Mark from "../components/Mark";
import RunDetail from "../components/RunDetail";

export default function Agents({ engine }: { engine: EngineState }) {
  const threads = engine.snapshot?.threads ?? [];
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="page-inner stack">
      <div className="page-head">
        <h1 className="page-title">Agents</h1>
        <span className="muted" style={{ fontSize: 12.5 }}>{threads.length} thread{threads.length === 1 ? "" : "s"}</span>
      </div>

      {threads.length === 0 ? (
        <div className="panel empty">No agent runs yet. Run a task from <b>Requests</b>.</div>
      ) : (
        <div className="rows">
          {threads.map((t) => {
            const isOpen = open === t.todo_id;
            const last = t.messages[t.messages.length - 1];
            return (
              <div className="panel hover" key={t.todo_id} style={{ overflow: "hidden" }}>
                <button
                  className="rowline"
                  style={{ border: 0, background: "none", width: "100%", cursor: "pointer", borderRadius: 0 }}
                  onClick={() => setOpen(isOpen ? null : t.todo_id)}
                >
                  <span className="av" style={{ width: 30, height: 30, flex: "0 0 auto", borderRadius: 9, display: "grid", placeItems: "center", border: "1px solid var(--hair)", background: "var(--glass)" }}>
                    <Mark className="mark" />
                  </span>
                  <div className="grow">
                    <div className="t">{t.title}</div>
                    {last ? <div className="d">{last.text}</div> : null}
                  </div>
                  <span className="faint" style={{ fontSize: 12 }}>{t.messages.length} msg · {t.actions.length} act</span>
                  <span className="faint" style={{ fontSize: 12 }}>{isOpen ? "▾" : "▸"}</span>
                </button>
                {isOpen ? (
                  <div className="stack sm" style={{ padding: "6px 16px 16px" }}>
                    <RunDetail projectId={projectFor(engine.snapshot, t.todo_id)} todoId={t.todo_id} />
                    <div className="hr" />
                    {t.actions.length ? (
                      <div className="toolbar" style={{ flexWrap: "wrap" }}>
                        {t.actions.map((a, i) => (
                          <span className="chip" key={i}><span className="swatch" />{a.label}</span>
                        ))}
                      </div>
                    ) : null}
                    {t.messages.map((m, i) => (
                      <div className={`turn ${m.role === "assistant" ? "pip" : "you"}`} key={i} style={{ maxWidth: "100%" }}>
                        <div className="bubble">{m.text}</div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
