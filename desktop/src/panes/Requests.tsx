import { useMemo, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import type { Project, Todo } from "../lib/types";
import ResultPath from "../components/ResultPath";
import Markdown from "../components/Markdown";

interface Item extends Todo {
  project: Project;
}

export default function Requests({
  engine,
  focusProject,
  onClearFocus,
  paused = false,
  onAskPip,
}: {
  engine: EngineState;
  focusProject?: string | null;
  onClearFocus?: () => void;
  paused?: boolean;
  onAskPip?: (prompt: string) => void;
}) {
  const projects = engine.snapshot?.projects ?? [];
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; title: string; text: string; path?: string } | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newProject, setNewProject] = useState("");
  const [resultPath, setResultPath] = useState("");
  const [query, setQuery] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [serving, setServing] = useState(false);
  const [serverNote, setServerNote] = useState("");

  const all: Item[] = useMemo(
    () => projects.flatMap((p) => p.todos.map((t) => ({ ...t, project: p }))),
    [projects],
  );
  const focused = focusProject ? projects.find((p) => p.id === focusProject) : undefined;
  const scoped = focusProject ? all.filter((t) => t.project.id === focusProject) : all;
  const needle = query.trim().toLowerCase();
  const matches = (t: Item) =>
    !needle || `${t.title} ${t.project.title} ${t.owner ?? ""}`.toLowerCase().includes(needle);
  const pending = scoped.filter((t) => t.state !== "done").filter(matches);
  const done = scoped.filter((t) => t.state === "done").filter(matches);

  async function run(todo: Item) {
    setRunning(todo.id);
    setErr(null);
    setResult(null);
    try {
      const out = await api.run(todo.id);
      const msgs = out.thread.messages;
      setResult({
        id: todo.id,
        title: todo.title,
        text: msgs.length ? msgs[msgs.length - 1].text : "done.",
        path: todo.result_path,
      });
      engine.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(null);
    }
  }

  async function preview() {
    if (!focused) return;
    setServing(true);
    setServerNote("");
    setErr(null);
    try {
      const out = await api.startServer(focused.id);
      setServerNote(
        out.server.url
          ? `running at ${out.server.url}`
          : out.server.status === "failed"
            ? out.server.error || "the dev server failed to start"
            : "starting — no localhost URL printed yet",
      );
      engine.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setServing(false);
    }
  }

  async function stopPreview() {
    if (!focused) return;
    try {
      await api.stopServer(focused.id);
      setServerNote("stopped");
      engine.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function addRequest() {
    const title = newTitle.trim();
    const path = resultPath.trim();
    if (!title || !path) return;
    try {
      await api.createRequests([{ project_id: newProject || projects[0]?.id || "", title, result_path: path }]);
      setNewTitle("");
      setResultPath("");
      engine.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="page-inner stack">
      <div className="toolbar" style={{ alignItems: "center" }}>
        <h1 className="page-title">Requests</h1>
        {focused ? (
          <button className="btn btn-sm" onClick={onClearFocus} title="Show every project">
            {focused.title} / show all ✕
          </button>
        ) : null}
      </div>

      {focused?.repo ? (
        <div className="panel pad stack sm">
          <div className="toolbar" style={{ alignItems: "center" }}>
            <span className="mono faint" style={{ fontSize: 12 }}>{focused.repo}</span>
            {focused.branch ? <span className="mono faint" style={{ fontSize: 12 }}>{focused.branch}</span> : null}
          </div>
          <span className="faint" style={{ fontSize: 12 }}>
            working tree: <span className="mono">{focused.root}</span>
          </span>
          {focused.commands ? (
            <span className="faint" style={{ fontSize: 12 }}>
              {(["test", "build", "lint", "dev"] as const)
                .filter((k) => focused.commands?.[k])
                .map((k) => `${k}: ${focused.commands?.[k]}`)
                .join("  /  ") || "no commands detected"}
            </span>
          ) : null}
          <div className="toolbar">
            <button className="btn btn-sm" onClick={() => void preview()} disabled={serving || !focused.commands?.dev}>
              {serving ? "starting…" : "Start preview"}
            </button>
            <button className="btn btn-sm" onClick={() => void stopPreview()}>Stop preview</button>
            {serverNote ? <span className="faint" style={{ fontSize: 12 }}>{serverNote}</span> : null}
          </div>
        </div>
      ) : null}

      <div className="panel pad stack sm">
        <div className="toolbar">
          <input className="input grow" style={{ flex: 1 }} placeholder="New request…" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void addRequest()} />
          <select className="input select" value={newProject} onChange={(e) => setNewProject(e.target.value)}>
            <option value="">{projects[0]?.title ?? "— no project —"}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>
          <button className="btn btn-primary btn-sm" onClick={() => void addRequest()} disabled={!newTitle.trim() || !resultPath.trim() || projects.length === 0}>Add</button>
        </div>
        <div className="toolbar">
          <input
            className="input grow"
            style={{ flex: 1 }}
            value={resultPath}
            onChange={(e) => setResultPath(e.target.value)}
            placeholder="Result path — file or folder, required"
            aria-label="Result path"
          />
          <button
            className="btn btn-sm"
            disabled={!newTitle.trim()}
            onClick={() => {
              const project = projects.find((p) => p.id === (newProject || projects[0]?.id));
              const prompt = `Suggest one file or folder path for the request "${newTitle.trim() || "this request"}" in the project "${project?.title ?? ""}". Reply with only the path.`;
              onAskPip?.(prompt);
            }}
            title="Ask Pip where this result should live"
          >
            Ask Pip
          </button>
        </div>
        <span className="faint" style={{ fontSize: 12 }}>
          Required. A file or folder where the finished work should land.
        </span>
      </div>

      <div className="toolbar">
        <input
          className="input grow"
          style={{ flex: 1 }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter requests…"
          aria-label="Filter requests"
        />
        <span className="faint" style={{ fontSize: 12.5 }}>{pending.length} pending</span>
        <button
          className="btn btn-sm"
          disabled={!pending.length || running !== null || paused}
          onClick={() => void run(pending[0])}
          title={paused ? "Resume work in Run control to start this" : "Run the first pending request"}
        >
          {running && pending.some((t) => t.id === running) ? "running…" : "Run next"}
        </button>
      </div>

      {err ? <div className="panel pad" style={{ color: "var(--ember)" }}>{err}</div> : null}

      {result ? (
        <div className="panel pad stack sm">
          <div className="toolbar">
            <span className="spacer" style={{ flex: 1 }} />
            <button className="btn-icon" onClick={() => setResult(null)} aria-label="Dismiss result">
              ✕
            </button>
          </div>
          <div style={{ fontSize: 14.5, fontWeight: 600 }}>{result.title}</div>
          <div className="muted" style={{ fontSize: 13, lineHeight: 1.55, maxHeight: 220, overflow: "auto" }}>
            <Markdown text={result.text} />
          </div>
          {result.path ? (
            <div className="toolbar" style={{ marginTop: 4 }}>
              <ResultPath path={result.path} />
            </div>
          ) : null}
        </div>
      ) : null}

      <section className="stack">
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>Pending</h2>
        </div>
        {pending.length === 0 ? (
          <div className="panel empty">
            {query.trim() ? "No pending requests match that filter." : <>Nothing pending. Ask Pip in <b>Talk</b> to create work.</>}
          </div>
        ) : (
          <div className="rows">
            {pending.map((t) => (
              <div key={t.id} className="rowline">
                <span className="tick" />
                <div className="grow">
                  <div className="t">{t.title}</div>
                  <div className="d">{t.project.title}{t.estimate ? ` / est ${t.estimate}` : ""}</div>
                  <ResultPath path={t.result_path} />
                </div>
                <button
                  className="btn btn-sm"
                  disabled={running !== null || paused}
                  onClick={() => void run(t)}
                  title={paused ? "Resume work in Run control to start this" : "Run this request"}
                >
                  {running === t.id ? "running…" : "Run agent"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="stack">
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>Completed</h2>
        </div>
        {done.length === 0 ? (
          <div className="panel empty">
            {query.trim() ? "No completed requests match that filter." : "No completed tasks yet."}
          </div>
        ) : (
          <div className="rows">
            {done.map((t) => (
              <div key={t.id} className="rowline done">
                <span className="tick on">✓</span>
                <div className="grow">
                  <div className="t">{t.title}</div>
                  <div className="d">{t.project.title}</div>
                  <ResultPath path={t.result_path} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
