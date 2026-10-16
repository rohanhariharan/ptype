import { useMemo, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import type { Project, Todo } from "../lib/types";

interface Item extends Todo {
  project: Project;
}

export default function Requests({ engine }: { engine: EngineState }) {
  const projects = engine.snapshot?.projects ?? [];
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; text: string } | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newProject, setNewProject] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const all: Item[] = useMemo(
    () => projects.flatMap((p) => p.todos.map((t) => ({ ...t, project: p }))),
    [projects],
  );
  const pending = all.filter((t) => t.state !== "done");
  const done = all.filter((t) => t.state === "done");

  async function run(todo: Item) {
    setRunning(todo.id);
    setErr(null);
    setResult(null);
    try {
      const out = await api.run(todo.id);
      const msgs = out.thread.messages;
      setResult({ id: todo.id, text: msgs.length ? msgs[msgs.length - 1].text : "done." });
      engine.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(null);
    }
  }

  async function addRequest() {
    const title = newTitle.trim();
    if (!title) return;
    try {
      await api.createRequests([{ project_id: newProject || projects[0]?.id || "", title }]);
      setNewTitle("");
      engine.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="page-inner stack">
      <h1 className="page-title">Requests</h1>

      <div className="panel pad stack sm">
        <div className="toolbar">
          <input className="input grow" style={{ flex: 1 }} placeholder="New request…" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void addRequest()} />
          <select className="input select" value={newProject} onChange={(e) => setNewProject(e.target.value)}>
            <option value="">{projects[0]?.title ?? "— no project —"}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>
          <button className="btn btn-primary btn-sm" onClick={() => void addRequest()} disabled={!newTitle.trim() || projects.length === 0}>Add</button>
        </div>
      </div>

      {err ? <div className="panel pad" style={{ color: "var(--ember)" }}>{err}</div> : null}

      <section className="stack">
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>Pending</h2>
          <span className="pill idle">{pending.length}</span>
        </div>
        {pending.length === 0 ? (
          <div className="panel empty">Nothing pending. Ask Pip in <b>Talk</b> to create work.</div>
        ) : (
          <div className="rows">
            {pending.map((t) => (
              <div key={t.id} className="rowline">
                <span className="tick" />
                <div className="grow">
                  <div className="t">{t.title}</div>
                  <div className="d">{t.project.title}{t.estimate ? ` · est ${t.estimate}` : ""}</div>
                  {result?.id === t.id ? <div className="d" style={{ color: "var(--r3)", whiteSpace: "normal" }}>{result.text}</div> : null}
                </div>
                <button className="btn btn-sm" disabled={running !== null} onClick={() => void run(t)}>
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
          <span className="pill ok">{done.length}</span>
        </div>
        {done.length === 0 ? (
          <div className="panel empty">No completed tasks yet.</div>
        ) : (
          <div className="rows">
            {done.map((t) => (
              <div key={t.id} className="rowline done">
                <span className="tick on">✓</span>
                <div className="grow">
                  <div className="t">{t.title}</div>
                  <div className="d">{t.project.title}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
