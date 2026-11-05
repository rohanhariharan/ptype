import { useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { progress } from "../lib/useEngine";
import type { Project, Section, Todo } from "../lib/types";

interface Pending extends Todo {
  project: Project;
}

function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** The overview is a glance, not a workspace: what is next, where the projects
 *  stand, and what just happened. Detail lives in Requests, Talk and the
 *  project pages. */
export default function Overview({
  engine,
  go,
  onOpenProject,
  paused = false,
}: {
  engine: EngineState;
  go: (s: Section) => void;
  onOpenProject: (id: string) => void;
  paused?: boolean;
}) {
  const { snapshot } = engine;
  const projects = snapshot?.projects ?? [];
  const events = snapshot?.events ?? [];
  const [running, setRunning] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<{ id: string; title: string; text: string } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const allTodos = projects.flatMap((p) => p.todos);
  const { done, total } = progress(allTodos);
  const pending: Pending[] = projects.flatMap((p) =>
    p.todos.filter((t) => t.state !== "done").map((t) => ({ ...t, project: p })),
  );
  const next = pending.slice(0, 3);
  const recent = events.slice(-5).reverse();

  async function run(todo: Pending) {
    if (running) return;
    setRunning(todo.id);
    setRunError(null);
    setRunResult(null);
    try {
      const out = await api.run(todo.id);
      const messages = out.thread.messages;
      setRunResult({
        id: todo.id,
        title: todo.title,
        text: messages.length ? messages[messages.length - 1].text : "done.",
      });
      engine.refresh();
    } catch (e) {
      setRunError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(null);
    }
  }

  // First start: one invitation and one button. Nothing else.
  if (projects.length === 0 && events.length === 0) {
    return (
      <div className="page-inner">
        <div className="ov ov-first">
          <h1 className="page-title">Many agents. <em>One pattern.</em></h1>
          <p>Tell Pip what you want to make. Typecode files the work, runs an agent and shows you the pattern as it forms.</p>
          <button className="btn btn-primary" onClick={() => go("talk")}>Talk to Pip</button>
        </div>
      </div>
    );
  }

  const resultLine = runResult?.text.trim().split("\n").find(Boolean) ?? "done.";

  return (
    <div className="page-inner">
      <div className="ov">
        <header className="ov-head">
          <h1 className="page-title">Overview</h1>
          <span className="ov-meta">
            {projects.length} project{projects.length === 1 ? "" : "s"} · {done}/{total} done
            {pending.length ? ` · ${pending.length} open` : ""}
          </span>
          {paused ? <span className="pill warn">paused</span> : null}
        </header>

        <section className="ov-section">
          <div className="ov-label">Next up</div>
          {pending.length === 0 ? (
            <p className="ov-empty">Nothing waiting.</p>
          ) : (
            <>
              <div className="ov-list">
                {next.map((t) => (
                  <div className="ov-row" key={t.id}>
                    <span className="ov-title">{t.title}</span>
                    {projects.length > 1 ? <span className="ov-tag">{t.project.title}</span> : null}
                    <button
                      className="ov-run"
                      disabled={running !== null || paused}
                      onClick={() => void run(t)}
                      title={paused ? "Resume work in Run control to start this" : "Run this request"}
                    >
                      {running === t.id ? "running…" : "Run"}
                    </button>
                  </div>
                ))}
              </div>
              {pending.length > next.length ? (
                <button className="ov-more" onClick={() => go("requests")}>
                  +{pending.length - next.length} more <span aria-hidden="true">→</span>
                </button>
              ) : null}
            </>
          )}

          {runResult ? (
            <div className="ov-result">
              <span className="ov-done">✓</span>
              <div className="ov-result-body">
                <b>{runResult.title}</b>
                <span>{resultLine}</span>
              </div>
              <button className="ov-dismiss" onClick={() => setRunResult(null)} aria-label="Dismiss result">✕</button>
            </div>
          ) : null}
          {runError ? <p className="ov-error">{runError}</p> : null}
        </section>

        <section className="ov-section">
          <div className="ov-label">Projects</div>
          {projects.length === 0 ? (
            <p className="ov-empty">No projects yet. Ask Pip to create one in Talk.</p>
          ) : (
            <div className="ov-list">
              {projects.map((p) => {
                const pr = progress(p.todos);
                return (
                  <button className="ov-row ov-project" key={p.id} onClick={() => onOpenProject(p.id)}>
                    <span className="ov-code">{p.code || p.id.slice(0, 6)}</span>
                    <span className="ov-title">{p.title}</span>
                    <span className="ov-count">{pr.done}/{pr.total}</span>
                    <span className="ov-arrow" aria-hidden="true">→</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {recent.length ? (
          <section className="ov-section">
            <div className="ov-label">Recent</div>
            <div className="ov-recent">
              {recent.map((e) => (
                <div className="ov-event" key={e.id}>
                  <span className="ov-time">{clock(e.ts)}</span>
                  <span className="ov-event-title">{e.title}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
