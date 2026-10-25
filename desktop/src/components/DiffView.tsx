import { useMemo, useState } from "react";
import { diffStat, sideBySide } from "../lib/diff";
import { api } from "../lib/api";

/** A streamed file write, rendered side by side (before | after). */
export default function DiffView({ path, before, after }: { path: string; before: string; after: string }) {
  const rows = useMemo(() => sideBySide(before, after), [before, after]);
  const stat = useMemo(() => diffStat(rows), [rows]);
  const isNew = !before;
  const isReport = path.toLowerCase().endsWith(".md");
  const [exporting, setExporting] = useState<"obsidian" | "notion" | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [exportPath, setExportPath] = useState<string | null>(null);

  async function exportReport(target: "obsidian" | "notion") {
    setExporting(target);
    setExportNote(null);
    setExportUrl(null);
    setExportPath(null);
    try {
      const result = await api.exportReport(target, path);
      setExportNote(result.message);
      setExportUrl(result.url ?? null);
      setExportPath(result.path ?? null);
    } catch (err) {
      setExportNote(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(null);
    }
  }

  const col = (side: "left" | "right") =>
    rows.map((r, i) => {
      const cell = r[side];
      const kind = side === "left" ? (r.type === "del" || r.type === "change" ? "del" : "") : r.type === "ins" || r.type === "change" ? "ins" : "";
      return (
        <div className={`dline ${cell ? kind : "empty"}`} key={i}>
          <span className="ln">{cell?.n ?? ""}</span>
          <span className="lt">{cell?.text ?? ""}</span>
        </div>
      );
    });

  return (
    <div className="diff">
      <div className="diff-head">
        <span className="mono" style={{ fontSize: 12.5 }}>
          {path}
        </span>
        {isNew ? <span className="pill ok">new</span> : null}
        <span className="spacer" style={{ flex: 1 }} />
        {isReport ? (
          <span className="diff-export">
            <button
              className="btn btn-sm"
              disabled={exporting !== null}
              onClick={() => void exportReport("obsidian")}
              title="Copy this report into your Obsidian vault"
            >
              {exporting === "obsidian" ? "saving…" : "Obsidian"}
            </button>
            <button
              className="btn btn-sm"
              disabled={exporting !== null}
              onClick={() => void exportReport("notion")}
              title="Create a Notion page from this report"
            >
              {exporting === "notion" ? "sending…" : "Notion"}
            </button>
          </span>
        ) : null}
        <span className="diff-stat">
          <span style={{ color: "var(--r3)" }}>+{stat.add}</span> <span style={{ color: "var(--ember)" }}>−{stat.del}</span>
        </span>
      </div>
      {exportNote ? (
        <div className="diff-export-note">
          <span>{exportNote}</span>
          {exportPath ? <button className="linkish" onClick={() => void api.revealPath(exportPath).catch(() => undefined)}>Reveal</button> : null}
          {exportUrl ? <a href={exportUrl} target="_blank" rel="noreferrer">Open Notion page</a> : null}
        </div>
      ) : null}
      <div className="diff-body">
        <div className="diff-col">{col("left")}</div>
        <div className="diff-col">{col("right")}</div>
      </div>
    </div>
  );
}
