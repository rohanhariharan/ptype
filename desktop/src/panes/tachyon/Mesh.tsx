import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import type { EngineState } from "../../lib/useEngine";
import type { MeshResp, Pip } from "../../lib/types";
import MeshFigure, { type MeshMessage, type MeshProvider, type MeshWorker } from "./MeshFigure";
import { agentIndexFor } from "./meshAgents";

const EMPTY: MeshResp = { agents: [], running: [] };

/** Tachyon · Mesh — the live agent network. Start an agent on a project, stop
 *  everything, and watch what each agent is doing right now. */
export default function Mesh({ engine }: { engine: EngineState }) {
  const agents = engine.snapshot?.agents ?? [];
  const projects = engine.snapshot?.projects ?? [];
  const events = engine.snapshot?.events ?? [];
  const [pips, setPips] = useState<Pip[]>([]);
  const [mesh, setMesh] = useState<MeshResp>(EMPTY);
  const [project, setProject] = useState("");
  const [agent, setAgent] = useState("");
  const [warn, setWarn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api.pips().then(setPips).catch(() => {});
    void api.mesh().then(setMesh).catch(() => {});
  }, [engine.snapshot]);

  useEffect(() => {
    if (!project && projects.length) setProject(projects[projects.length - 1].id);
    if (!agent && mesh.agents.length) setAgent(mesh.agents[0].id);
  }, [projects, mesh.agents, project, agent]);

  const { providers, centerWorkers } = useMemo(() => {
    const groups = new Map<number, MeshWorker[]>();
    const center: MeshWorker[] = [];
    for (const p of pips) {
      const idx = agentIndexFor(p.provider ?? "");
      if (idx.length) {
        for (const i of idx) {
          const arr = groups.get(i) ?? [];
          arr.push({ kind: "pip" });
          groups.set(i, arr);
        }
      } else {
        center.push({ kind: "pip" });
      }
    }
    const now = Date.now();
    const present = new Set<number>(groups.keys());
    const working = new Set<number>();
    agents.forEach((a) => {
      agentIndexFor(a.name).forEach((i) => {
        present.add(i);
        if (now - a.last_seen < 15000) working.add(i);
      });
    });
    const providers: MeshProvider[] = [...present]
      .sort((a, b) => a - b)
      .map((i) => ({ index: i, working: working.has(i), workers: groups.get(i) ?? [] }));
    return { providers, centerWorkers: center };
  }, [pips, agents]);

  const messages = useMemo<MeshMessage[]>(() => {
    const now = Date.now();
    const out: MeshMessage[] = [];
    for (const e of engine.snapshot?.messageEdges ?? []) {
      const age = now - e.last_ts;
      if (age > 120000) continue;
      const a = agentIndexFor(e.from);
      const b = agentIndexFor(e.to);
      if (a.length && b.length && a[0] !== b[0]) {
        out.push({ from: a[0], to: b[0], count: e.count, opacity: Math.max(0.12, 1 - age / 120000) });
      }
    }
    return out;
  }, [engine.snapshot]);

  const now = Date.now();

  // What each agent is doing right now.
  const live = useMemo(() => {
    const rows: { key: string; agent: string; project?: string; task?: string; action?: string; working: boolean; starting?: boolean }[] = [];
    const findTask = (name: string) => {
      const n = name.toLowerCase();
      for (const p of projects) {
        for (const t of p.todos) {
          if (!t.owner || t.state === "done") continue;
          const o = t.owner.toLowerCase();
          if (o === n || o.startsWith(n) || n.startsWith(o)) return { task: t, project: p.title };
        }
      }
      return undefined;
    };
    for (const a of agents) {
      const hit = findTask(a.name);
      const lastEv = hit ? [...events].reverse().find((e) => e.todo_id === hit.task.id) : undefined;
      rows.push({
        key: a.name,
        agent: a.name,
        project: hit?.project,
        task: hit?.task.title,
        action: lastEv?.title,
        working: now - a.last_seen < 15000,
      });
    }
    for (const r of mesh.running) {
      const title = projects.find((p) => p.id === r.project_id)?.title;
      if (rows.some((x) => x.agent === r.agent && x.project === title)) continue;
      rows.push({ key: `${r.id}`, agent: r.agent, project: title, starting: true, working: true });
    }
    return rows;
  }, [agents, projects, events, mesh.running, now]);

  async function doLaunch() {
    if (!project || !agent) return;
    setBusy(true);
    try {
      await api.launchAgent(project, agent);
      await api.mesh().then(setMesh).catch(() => {});
      engine.refresh();
      setWarn(false);
    } finally {
      setBusy(false);
    }
  }

  async function stopAll() {
    setBusy(true);
    try {
      await api.stopAllAgents();
      await api.mesh().then(setMesh).catch(() => {});
      engine.refresh();
    } finally {
      setBusy(false);
    }
  }

  const canLaunch = Boolean(project && agent && projects.length && mesh.agents.length);

  return (
    <div className="page-inner stack">
      <div className="page-head">
        <h1 className="page-title">Tachyon</h1>
        <span className="muted" style={{ fontSize: 12.5 }}>
          {providers.length} providers · {mesh.running.length} running · one ledger
        </span>
      </div>

      {/* control panel */}
      <div className="panel pad" style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="kicker">Start an agent</span>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn btn-sm" onClick={() => void stopAll()} disabled={busy || mesh.running.length === 0}>
            Stop all
          </button>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <select className="input select" value={project} onChange={(e) => setProject(e.target.value)} style={{ maxWidth: 240 }}>
            {projects.length === 0 ? <option value="">no projects</option> : null}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <select className="input select" value={agent} onChange={(e) => setAgent(e.target.value)} style={{ maxWidth: 170 }}>
            {mesh.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          <button className="btn btn-primary" onClick={() => setWarn(true)} disabled={!canLaunch}>
            Launch
          </button>
        </div>
      </div>

      <div className="panel" style={{ padding: 14, overflow: "hidden" }}>
        <MeshFigure providers={providers} centerWorkers={centerWorkers} messages={messages} />
      </div>

      {/* doing now */}
      <div className="panel" style={{ padding: "12px 14px" }}>
        <div className="kicker" style={{ marginBottom: 8 }}>Doing now</div>
        {live.length === 0 ? (
          <div className="faint" style={{ fontSize: 12.5 }}>No agents active.</div>
        ) : (
          <div className="rows">
            {live.map((r) => (
              <div className="rowline" key={r.key}>
                <span className={`pill ${r.working ? "ok" : "idle"}`}>{r.starting ? "starting" : r.working ? "working" : "idle"}</span>
                <div className="grow">
                  <div className="t">
                    {r.agent}
                    {r.project ? ` · ${r.project}` : ""}
                  </div>
                  <div className="d">{r.task ?? r.action ?? (r.starting ? "spinning up…" : "waiting for work")}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {warn ? (
        <div className="modal-backdrop" onClick={() => setWarn(false)}>
          <div className="modal panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Start {mesh.agents.find((a) => a.id === agent)?.label ?? agent}</h3>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.6 }}>
                Using Tachyon requires <b style={{ color: "var(--ink)" }}>dangerous permissions</b> (automode). Continue?
              </p>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
                <button className="btn" onClick={() => setWarn(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary" onClick={() => void doLaunch()} disabled={busy}>
                  {busy ? "Starting…" : "Continue"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
