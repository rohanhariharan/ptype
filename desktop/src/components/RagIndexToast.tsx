import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { RagStatus } from "../lib/types";

function eta(ms: number | null): string {
  if (ms == null) return "";
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `~${s}s left`;
  return `~${Math.ceil(s / 60)}m left`;
}

/** The global reindex toast: visible from any tab while project files are being
 *  indexed, with a live chunk count and an estimate from the real rate. */
export default function RagIndexToast() {
  const [status, setStatus] = useState<RagStatus | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const load = async () => {
      try {
        const next = await api.ragStatus();
        if (!alive) return;
        setStatus(next);
        timer = window.setTimeout(load, next.progress.running ? 800 : 3000);
      } catch {
        timer = window.setTimeout(load, 3000);
      }
    };
    const kick = () => {
      window.clearTimeout(timer);
      void load();
    };
    void load();
    window.addEventListener("typecode:rag-index", kick);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.removeEventListener("typecode:rag-index", kick);
    };
  }, []);

  const p = status?.progress;
  useEffect(() => {
    if (!p || (!p.running && p.phase !== "done" && p.phase !== "error")) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [p?.running, p?.phase]);

  if (!p) return null;
  const doneRecent = p.phase === "done" && p.finishedAt != null && now - p.finishedAt < 4200;
  const errRecent = p.phase === "error" && p.finishedAt != null && now - p.finishedAt < 6000;
  if (!p.running && !doneRecent && !errRecent) return null;

  const elapsed = p.startedAt ? now - p.startedAt : 0;
  const rate = p.done > 0 && elapsed > 0 ? p.done / elapsed : 0;
  const remaining = p.total > 0 ? Math.max(0, p.total - p.done) : 0;
  const etaMs = rate > 0 ? remaining / rate : null;
  const pct = p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0;

  const title = p.running ? "reindexing" : p.phase === "done" ? "index ready" : "index failed";
  const detail = p.running
    ? p.phase === "scanning"
      ? "scanning project files…"
      : p.phase === "chunking"
        ? "chunking files…"
        : `${p.done.toLocaleString()} / ${p.total.toLocaleString()} chunks`
    : p.phase === "done"
      ? `${status?.chunks.toLocaleString() ?? 0} chunks / ${status?.files.toLocaleString() ?? 0} files`
      : p.error ?? "unknown error";

  return (
    <aside className={`rag-toast panel${p.phase === "error" ? " bad" : ""}`} aria-live="polite">
      <div className="rag-toast-head">
        <span>{title}</span>
        {p.running ? <b>{p.total ? `${pct}%` : ""}</b> : null}
      </div>
      <div className="rag-toast-detail">{detail}</div>
      <div className={`rag-toast-bar${p.total ? "" : " indeterminate"}`}>
        <i style={{ width: p.total ? `${Math.max(2, pct)}%` : "22%" }} />
      </div>
      <div className="rag-toast-foot">
        <span>{p.running ? "local index" : p.phase === "done" ? "ready" : "check the RAG page"}</span>
        <span>{p.running ? eta(etaMs) : ""}</span>
      </div>
    </aside>
  );
}
