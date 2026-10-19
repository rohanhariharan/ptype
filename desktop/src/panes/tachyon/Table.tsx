import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import type { EngineState } from "../../lib/useEngine";
import type { TableTopic } from "../../lib/types";

function fmt(t: TableTopic): string {
  if (t.type === "boolean") return t.value ? "true" : "false";
  if (t.type === "number") return Number(t.value).toLocaleString();
  if (t.type === "string[]") return (t.value as string[]).join(", ");
  return String(t.value);
}

/** Tachyon · Table — our version of NetworkTables. A live key/value topic tree
 *  over the ledger. It reads through the engine and updates on the event bus, so
 *  humans and the device watch the same state the agents drive. */
export default function Table({ engine }: { engine: EngineState }) {
  const [topics, setTopics] = useState<TableTopic[]>([]);
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    let alive = true;
    void api
      .table()
      .then((r) => {
        if (alive) {
          setTopics(r.topics);
          setCursor(r.cursor);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [engine.snapshot]);

  const groups = useMemo(() => {
    const m = new Map<string, TableTopic[]>();
    for (const t of topics) {
      const g = t.topic.split("/").filter(Boolean)[1] ?? "root";
      const arr = m.get(g) ?? [];
      arr.push(t);
      m.set(g, arr);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [topics]);

  return (
    <div className="page-inner stack">
      <div className="page-head">
        <h1 className="page-title">Table</h1>
        <span className="muted" style={{ fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 7, height: 7, borderRadius: 99, background: "var(--ember)", display: "inline-block" }} />
          live · {topics.length} topics · cursor {cursor}
        </span>
      </div>

      {topics.length === 0 ? (
        <div className="panel empty">No topics yet — the table fills as agents connect and work.</div>
      ) : (
        <div className="grid-2">
          {groups.map(([g, list]) => (
            <div className="panel" key={g} style={{ padding: "14px 16px" }}>
              <div className="kicker" style={{ marginBottom: 8 }}>
                /tachyon/{g}
              </div>
              <div className="rows">
                {list.map((t) => {
                  const leaf = t.topic.split("/").filter(Boolean).slice(2).join("/");
                  return (
                    <div className="rowline" key={t.topic}>
                      <span className="mono" style={{ fontSize: 12.5, color: "var(--ink)" }}>
                        {leaf}
                      </span>
                      <span className="grow" />
                      <span className="faint" style={{ fontSize: 11, marginRight: 8 }}>
                        {t.type}
                      </span>
                      <span className="mono" style={{ fontSize: 12.5 }}>
                        {fmt(t)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
