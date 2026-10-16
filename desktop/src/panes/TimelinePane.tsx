import { useMemo, useState } from "react";
import type { EngineState } from "../lib/useEngine";
import { relTime } from "../lib/useEngine";

/** The same glyph language as ptype.app's timeline: ◆ filed · ▶ started ·
 *  {} wrote · ✓ passed · ⏺ committed, with a few geometric marks for the
 *  kinds the site doesn't show. */
const KIND_CHAR: Record<string, string> = {
  project: "◆",
  seed: "◆",
  request: "▸",
  run: "▶",
  pip: "▶",
  agent: "▶",
  commit: "⏺",
  done: "✓",
  flag: "✕",
  provider: "◈",
  mcp: "❖",
  plugin: "⬢",
  voice: "◉",
  auth: "◇",
  system: "◇",
};
const KIND_COLOR: Record<string, string> = {
  project: "var(--r4)",
  seed: "var(--r4)",
  request: "var(--r1)",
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
};

export default function TimelinePane({ engine }: { engine: EngineState }) {
  const events = engine.snapshot?.events ?? [];
  const recent = useMemo(() => events.slice(-12), [events]);
  const [sel, setSel] = useState<number | null>(null);
  const active = sel == null ? recent[recent.length - 1] : recent.find((e) => e.id === sel);

  return (
    <div className="page-inner stack">
      <div className="page-head">
        <h1 className="page-title">Timeline</h1>
        <span className="muted" style={{ fontSize: 12.5 }}>{events.length} events</span>
      </div>

      {events.length === 0 ? (
        <div className="panel empty">No events yet — the axis fills as work happens.</div>
      ) : (
        <>
          <div className="panel pad timeline">
            <div className="tl-scroll">
              <div className="tl-track">
                <div className="tl-line" />
                <div className="tl-items" style={{ gridAutoColumns: `minmax(64px, 1fr)` }}>
                  {recent.map((e) => (
                    <div className="tl-item" key={e.id}>
                      <button
                        className="tl-node"
                        style={{ ["--k" as string]: KIND_COLOR[e.kind] ?? "var(--r4)", background: "none", border: 0, cursor: "pointer" }}
                        onClick={() => setSel(e.id)}
                        title={e.title}
                      >
                        {KIND_CHAR[e.kind] ?? "•"}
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
            {[...events].reverse().map((e) => (
              <div className="rowline" key={e.id}>
                <span
                  className="mono"
                  style={{ color: KIND_COLOR[e.kind] ?? "var(--r4)", fontSize: 17, width: 22, textAlign: "center" }}
                >
                  {KIND_CHAR[e.kind] ?? "•"}
                </span>
                <div className="grow">
                  <div className="t">{e.title}</div>
                  {e.detail ? <div className="d">{e.detail}</div> : null}
                </div>
                <span className="faint" style={{ fontSize: 12 }}>{relTime(e.ts)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
