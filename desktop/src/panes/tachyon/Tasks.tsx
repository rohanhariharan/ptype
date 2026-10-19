import { useMemo, useState } from "react";
import type { EngineState } from "../../lib/useEngine";

type Interlink = "running" | "ready" | "blocked" | "flagged" | "done";

/** Interlink task states — a projection of the stored state + dependencies. */
const STATE: Record<Interlink, { pill: string; label: string }> = {
  running: { pill: "warn", label: "running" },
  ready: { pill: "ok", label: "ready" },
  blocked: { pill: "idle", label: "blocked" },
  flagged: { pill: "err", label: "flagged" },
  done: { pill: "idle", label: "done" },
};

const ORDER: Interlink[] = ["running", "ready", "blocked", "flagged", "done"];

/** Tachyon · Tasks — the ledger's task projection. A task is `ready` iff every id
 *  in its `depends_on` is `done`; finishing a task releases its dependents. */
export default function Tasks({ engine }: { engine: EngineState }) {
  const projects = engine.snapshot?.projects ?? [];
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const rows = useMemo(
    () => projects.flatMap((p) => p.todos.map((t) => ({ ...t, project: p.title }))),
    [projects]
  );
  const byId = useMemo(() => new Map(rows.map((t) => [t.id, t])), [rows]);

  const stateOf = (t: (typeof rows)[number]): Interlink => {
    if (t.state === "done") return "done";
    if (t.state === "overdue") return "flagged";
    const deps = t.depends_on ?? [];
    const ready = deps.every((d) => byId.get(d)?.state === "done");
    if (!ready) return "blocked";
    return t.owner ? "running" : "ready";
  };

  const groups = useMemo(
    () => ORDER.map((s) => ({ state: s, items: rows.filter((r) => stateOf(r) === s) })).filter((g) => g.items.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, byId]
  );

  return (
    <div className="page-inner stack">
      <div className="page-head">
        <h1 className="page-title">Tasks</h1>
        <span className="muted" style={{ fontSize: 12.5 }}>
          {rows.length} tasks · {rows.filter((r) => stateOf(r) !== "done").length} open
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="panel empty">No tasks yet — file a request and they show up here.</div>
      ) : (
        groups.map((g) => {
          const isOpen = !collapsed[g.state];
          return (
            <div className="stack sm" key={g.state}>
              <button
                className="kicker"
                onClick={() => setCollapsed((c) => ({ ...c, [g.state]: !c[g.state] }))}
                aria-expanded={isOpen}
                style={{
                  background: "none",
                  border: 0,
                  padding: 0,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  color: "var(--faint)",
                }}
              >
                <span style={{ display: "inline-block", transition: "transform 0.15s ease", transform: isOpen ? "rotate(90deg)" : "none" }}>
                  ▸
                </span>
                {STATE[g.state].label} · {g.items.length}
              </button>
              {isOpen ? (
                <div className="rows">
                  {g.items.map((t) => (
                    <div className={`rowline${t.state === "done" ? " done" : ""}`} key={t.id}>
                      <span className={`pill ${STATE[stateOf(t)].pill}`}>{STATE[stateOf(t)].label}</span>
                      <div className="grow">
                        <div className="t">{t.title}</div>
                        <div className="d">
                          {t.project}
                          {t.owner ? ` · ${t.owner}` : ""}
                          {t.depends_on?.length ? ` · after ${t.depends_on.join(", ")}` : ""}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}
