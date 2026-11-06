import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { DiffRecord, ThreadDetail, WorkspaceListing } from "../lib/types";
import DiffView from "./DiffView";
import Trajectory from "./Trajectory";
import ResultPath from "./ResultPath";
import { diffStat, sideBySide } from "../lib/diff";

/** What a run actually produced: every file it wrote (replayed as a diff) and
 *  the real workspace it landed in, openable in Finder. */

function size(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** +adds / −dels for a collapsed diff line. */
function statOf(d: DiffRecord): { add: number; del: number } {
  return diffStat(sideBySide(d.before, d.after));
}

export default function RunDetail({
  projectId,
  projectTitle,
  todoId,
  defaultTab = "changes",
}: {
  projectId: string;
  projectTitle?: string;
  todoId: string;
  defaultTab?: "changes" | "files";
}) {
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [ws, setWs] = useState<WorkspaceListing | null>(null);
  const [tab, setTab] = useState<"changes" | "files">(defaultTab);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    void api
      .thread(todoId)
      .then(setDetail)
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    if (projectId) void api.workspace(projectId).then(setWs).catch(() => {});
  }, [todoId, projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const diffs = detail?.diffs ?? [];
  const files = ws?.files ?? [];
  const actions = detail?.thread.actions ?? [];

  const counts = useMemo(() => {
    const actions = detail?.thread.actions ?? [];
    return {
      shell: actions.filter((a) => a.kind === "shell").length,
      tests: actions.filter((a) => a.kind === "test").length,
      steps: actions.length,
    };
  }, [detail]);

  const verdict = useMemo(() => {
    const tests = (detail?.thread.actions ?? []).filter((a) => a.kind === "test");
    const last = tests[tests.length - 1]?.label ?? "";
    if (/pass/i.test(last)) return "pass";
    if (/fail|flag/i.test(last)) return "fail";
    return "";
  }, [detail]);

  return (
    <div className="stack sm">
      <div className="toolbar">
        <span className="kicker">what it built</span>
        {projectTitle ? <span className="pill idle">{projectTitle}</span> : null}
        <span className="pill idle">{diffs.length} change{diffs.length === 1 ? "" : "s"}</span>
        <span className="pill idle">{files.length} file{files.length === 1 ? "" : "s"}</span>
        {counts.shell ? <span className="pill idle">{counts.shell} command{counts.shell === 1 ? "" : "s"}</span> : null}
        {verdict ? <span className={`pill ${verdict === "pass" ? "ok" : "err"}`}>{verdict}</span> : null}
        <span className="spacer" style={{ flex: 1 }} />
        {ws ? (
          <button className="btn btn-sm" onClick={() => void api.revealFile(projectId, "").catch(() => {})} title={ws.dir}>
            Reveal in Finder
          </button>
        ) : null}
      </div>

      {detail?.result_path ? (
        <div className="toolbar">
          <span className="kicker">result</span>
          <ResultPath path={detail.result_path} />
        </div>
      ) : null}

      {actions.length ? (
        <div className="panel" style={{ padding: "10px 12px" }}>
          <Trajectory actions={actions} />
        </div>
      ) : null}

      <div className="subtabs" style={{ alignSelf: "flex-start" }}>
        <button className={tab === "changes" ? "on" : ""} onClick={() => setTab("changes")}>
          Changes
        </button>
        <button className={tab === "files" ? "on" : ""} onClick={() => setTab("files")}>
          Files
        </button>
      </div>

      {err ? (
        <div className="faint" style={{ color: "var(--ember)", fontSize: 12.5 }}>
          {err}
        </div>
      ) : null}

      {tab === "changes" ? (
        diffs.length === 0 ? (
          <div className="faint" style={{ fontSize: 13 }}>
            No diffs recorded for this run{diffs ? " — diffs are only kept from now on." : "."}
          </div>
        ) : (
          <div className="stack sm">
            {diffs.map((d) => {
              const isOpen = !!open[d.id];
              const st = statOf(d);
              return (
                <div className="panel" key={d.id} style={{ overflow: "hidden" }}>
                  <button
                    className="run-line"
                    onClick={() => setOpen((o) => ({ ...o, [d.id]: !o[d.id] }))}
                  >
                    <span className="chev">{isOpen ? "▾" : "▸"}</span>
                    <span className="mono grow" style={{ fontSize: 12.5 }}>{d.path}</span>
                    {!d.before ? <span className="pill ok">new</span> : null}
                    <span className="diff-stat">
                      <span style={{ color: "var(--r3)" }}>+{st.add}</span>{" "}
                      <span style={{ color: "var(--ember)" }}>−{st.del}</span>
                    </span>
                  </button>
                  {isOpen ? (
                    <div className="run-diff">
                      <DiffView path={d.path} before={d.before} after={d.after} />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )
      ) : files.length === 0 ? (
        <div className="faint" style={{ fontSize: 13 }}>
          Nothing in the workspace yet.
        </div>
      ) : (
        <div className="rows">
          {files.map((f) => (
            <div className="rowline" key={f.path}>
              <span className="mono grow" style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis" }}>
                {f.path}
              </span>
              <span className="faint" style={{ fontSize: 11.5 }}>{size(f.bytes)}</span>
              <button className="btn btn-sm" onClick={() => void api.openFile(projectId, f.path).catch(() => {})}>
                Open
              </button>
              <button className="btn btn-sm" onClick={() => void api.revealFile(projectId, f.path).catch(() => {})}>
                Reveal
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
