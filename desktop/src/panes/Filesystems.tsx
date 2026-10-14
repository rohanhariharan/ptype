import { useState } from "react";
import type { EngineState } from "../lib/useEngine";

export default function Filesystems({ engine }: { engine: EngineState }) {
  const ws = engine.config?.workspace ?? "—";
  const [copied, setCopied] = useState(false);

  return (
    <div className="page-inner stack">
      <div className="panel pad stack sm">
        <div className="toolbar">
          <span className="kicker">workspace root</span>
          <span className="pill ok">local</span>
        </div>
        <div className="toolbar">
          <span className="mono" style={{ color: "var(--r4)", fontSize: 13 }}>{ws}</span>
          <button
            className="btn btn-sm"
            onClick={() => {
              void navigator.clipboard?.writeText(ws);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? "copied" : "Copy"}
          </button>
        </div>
        <p className="muted" style={{ fontSize: 13.5 }}>
          Every project lives here as a real folder with its own git repo. The agent writes files,
          runs allowlisted commands and commits before a task is done. Nothing leaves this machine.
        </p>
      </div>

      <div className="grid-2">
        <div className="panel pad stack sm">
          <div className="kicker">ledger</div>
          <div className="mono" style={{ fontSize: 13 }}>ptype.db · SQLite</div>
          <p className="muted" style={{ fontSize: 13 }}>Projects, requests, messages and the timeline.</p>
        </div>
        <div className="panel pad stack sm">
          <div className="kicker">mcp</div>
          <div className="mono" style={{ fontSize: 13 }}>{engine.config?.mcp ?? "—"}</div>
          <p className="muted" style={{ fontSize: 13 }}>Other agents reach the same ledger over this endpoint.</p>
        </div>
      </div>
    </div>
  );
}
