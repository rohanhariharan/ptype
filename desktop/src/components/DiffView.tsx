import { useMemo } from "react";
import { diffStat, sideBySide } from "../lib/diff";

/** A streamed file write, rendered side by side (before | after). */
export default function DiffView({ path, before, after }: { path: string; before: string; after: string }) {
  const rows = useMemo(() => sideBySide(before, after), [before, after]);
  const stat = useMemo(() => diffStat(rows), [rows]);
  const isNew = !before;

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
        <span className="diff-stat">
          <span style={{ color: "var(--r3)" }}>+{stat.add}</span> <span style={{ color: "var(--ember)" }}>−{stat.del}</span>
        </span>
      </div>
      <div className="diff-body">
        <div className="diff-col">{col("left")}</div>
        <div className="diff-col">{col("right")}</div>
      </div>
    </div>
  );
}
