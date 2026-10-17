import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { relTime } from "../lib/useEngine";
import type { Job } from "../lib/types";
import DiffView from "../components/DiffView";

const PILL: Record<string, string> = { done: "ok", error: "err", running: "warn", queued: "idle", stopped: "idle" };

/** Background chats: prompts that run detached on the engine. Start several, watch
 *  them progress here, and keep using the rest of the app while they run. */
export default function Background({ engine }: { engine: EngineState }) {
  const jobs: Job[] = engine.snapshot?.jobs ?? [];
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  const anyRunning = jobs.some((j) => j.status === "running" || j.status === "queued");

  // while anything is running, poll faster so progress feels live
  useEffect(() => {
    if (!anyRunning) return;
    const t = window.setInterval(() => engine.refresh(), 1500);
    return () => window.clearInterval(t);
  }, [anyRunning, engine]);

  async function start() {
    const p = prompt.trim();
    if (!p) return;
    setBusy(true);
    try {
      await api.startJob(p);
      setPrompt("");
      engine.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-inner stack">
      <div className="page-head">
        <h1 className="page-title">Background</h1>
        <span className="muted" style={{ fontSize: 12.5 }}>
          {jobs.filter((j) => j.status === "running").length} running · {jobs.length} total
        </span>
      </div>

      <div className="panel pad" style={{ display: "flex", gap: 10 }}>
        <input
          className="input"
          style={{ flex: 1 }}
          placeholder="Start a background chat — it runs on its own…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void start()}
          disabled={busy}
        />
        <button className="btn btn-primary" onClick={() => void start()} disabled={busy || !prompt.trim()}>
          Start
        </button>
      </div>

      {jobs.length === 0 ? (
        <div className="panel empty">
          No background chats yet. Start one above — it runs detached, so you can start
          more and keep working while they go.
        </div>
      ) : (
        jobs.map((j) => (
          <article className="panel" key={j.id} style={{ overflow: "hidden" }}>
            <div className="toolbar" style={{ padding: "11px 14px", gap: 10 }}>
              <span className={`pill ${PILL[j.status] ?? "idle"}`}>{j.status}</span>
              <span style={{ flex: 1, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {j.prompt}
              </span>
              <span className="faint" style={{ fontSize: 11.5 }}>{relTime(j.updated_at)}</span>
              {j.status === "running" || j.status === "queued" ? (
                <button className="btn btn-sm" onClick={() => void api.stopJob(j.id).then(() => engine.refresh())}>
                  Stop
                </button>
              ) : (
                <button className="btn btn-sm" onClick={() => void api.deleteJob(j.id).then(() => engine.refresh())}>
                  Delete
                </button>
              )}
            </div>
            {j.messages.length ? (
              <div className="stack sm" style={{ padding: "10px 16px 14px" }}>
                {j.messages.map((m) => {
                  if (m.role === "diff")
                    return <DiffView key={m.id} path={m.path ?? m.text} before={m.before ?? ""} after={m.after ?? ""} />;
                  if (m.role === "tool")
                    return (
                      <div className="action-line" key={m.id}>
                        <span className="arw">→</span>
                        <span className="txt">{m.text}</span>
                      </div>
                    );
                  if (m.role === "card") return <span className="chip" key={m.id}>{m.text}</span>;
                  if (m.role === "user")
                    return (
                      <div className="faint" key={m.id} style={{ fontSize: 12.5 }}>
                        you · {m.text}
                      </div>
                    );
                  return (
                    <div className="bubble" key={m.id} style={{ whiteSpace: "pre-wrap" }}>
                      {m.text}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </article>
        ))
      )}
    </div>
  );
}
