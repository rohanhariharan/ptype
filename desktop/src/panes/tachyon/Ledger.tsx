import { useMemo, useState } from "react";
import type { EngineState } from "../../lib/useEngine";
import { relTime } from "../../lib/useEngine";

/** Tachyon · Ledger — the append-only event log. This is the bus: every task, run
 *  and artifact is an event, and clients resume by cursor (`since`). */
export default function Ledger({ engine }: { engine: EngineState }) {
  const events = engine.snapshot?.events ?? [];
  const [kind, setKind] = useState<string | null>(null);

  const kinds = useMemo(
    () => Array.from(new Set(events.map((e) => e.kind))).sort(),
    [events]
  );
  const shown = useMemo(
    () => [...events].reverse().filter((e) => !kind || e.kind === kind),
    [events, kind]
  );
  const cursor = events.length ? events[events.length - 1].id : 0;

  return (
    <div className="page-inner stack">
      <div className="page-head">
        <h1 className="page-title">Ledger</h1>
        <span className="muted" style={{ fontSize: 12.5 }}>
          {events.length} events · cursor {cursor}
        </span>
      </div>

      {kinds.length ? (
        <div className="subtabs">
          <button className={!kind ? "on" : ""} onClick={() => setKind(null)}>
            all
          </button>
          {kinds.map((k) => (
            <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>
              {k}
            </button>
          ))}
        </div>
      ) : null}

      {shown.length === 0 ? (
        <div className="panel empty">The ledger is empty — events appear as agents work.</div>
      ) : (
        <div className="rows">
          {shown.map((e) => (
            <div className="rowline" key={e.id}>
              <span className="mono" style={{ color: "var(--faint)", fontSize: 12, width: 46 }}>
                #{e.id}
              </span>
              <span className="pill idle">{e.kind}</span>
              <div className="grow">
                <div className="t">{e.title}</div>
                {e.detail ? <div className="d">{e.detail}</div> : null}
              </div>
              <span className="faint" style={{ fontSize: 12 }}>{relTime(e.ts)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
