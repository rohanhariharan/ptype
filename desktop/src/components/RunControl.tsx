import { useState } from "react";
import type { ControlState, Job, MeshResp } from "../lib/types";

function elapsed(ts: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h`;
}

/** The visible control surface: what is running right now, and the switch that
 *  stops it. Collapsed to a pill while work is moving; expands into a drawer. */
export default function RunControl({
  control,
  jobs,
  mesh,
  open,
  onOpen,
  onClose,
  onPause,
  onResume,
  onStopRun,
  onStopJob,
  onRefresh,
}: {
  control: ControlState | null;
  jobs: Job[];
  mesh: MeshResp | null;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onPause: () => Promise<void>;
  onResume: () => Promise<void>;
  onStopRun: (id: string) => Promise<void>;
  onStopJob: (id: string) => Promise<void>;
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const paused = control?.paused ?? false;
  const runs = control?.runs ?? [];
  const activeJobs = jobs.filter((job) => job.status === "running" || job.status === "queued");
  const activeAgents = mesh?.running ?? [];
  const active = runs.length + activeJobs.length + activeAgents.length;

  if (!open && !paused && active === 0) return null;

  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  if (!open) {
    return (
      <button
        className={`run-pill${paused ? " paused" : ""}`}
        onClick={onOpen}
        title="Open run control"
      >
        <span>{paused ? "paused" : `${active} running`}</span>
        <span className="keycap">control</span>
      </button>
    );
  }

  return (
    <aside className="run-panel panel" aria-label="Run control">
      <div className="run-panel-head">
        <strong>Run control</strong>
        <span className="spacer" style={{ flex: 1 }} />
        <span className={`pill ${paused ? "warn" : active ? "ok" : "idle"}`}>
          {paused ? "paused" : active ? `${active} running` : "idle"}
        </span>
        <button className="btn-icon" onClick={onClose} aria-label="Close run control">
          ✕
        </button>
      </div>

      <div className="run-panel-actions">
        {paused ? (
          <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => void act("resume", onResume)}>
            {busy === "resume" ? "resuming…" : "Resume work"}
          </button>
        ) : (
          <button className="btn btn-sm" disabled={!!busy} onClick={() => void act("pause", onPause)}>
            {busy === "pause" ? "pausing…" : "Pause all work"}
          </button>
        )}
        <button className="btn btn-sm" onClick={onRefresh}>
          Refresh
        </button>
        <span className="spacer" style={{ flex: 1 }} />
        <span className="faint" style={{ fontSize: 11.5 }}>
          {paused ? "new runs are blocked" : "engine enforced"}
        </span>
      </div>

      {runs.length ? (
        <section className="run-section">
          <div className="run-section-head">
            <span>Task runs</span>
            <span>{runs.length}</span>
          </div>
          {runs.map((run) => (
            <div className="run-row" key={run.id}>
              <div className="grow">
                <div className="run-title">{run.title}</div>
                <div className="run-meta">
                  {run.status} · {elapsed(run.started_at)}
                  {run.stop_requested ? " · stopping" : ""}
                </div>
              </div>
              <button
                className="btn btn-sm"
                disabled={!!busy || run.stop_requested}
                onClick={() => void act(`run-${run.id}`, () => onStopRun(run.id))}
              >
                {run.stop_requested ? "stopping…" : "Stop"}
              </button>
            </div>
          ))}
        </section>
      ) : null}

      {activeJobs.length ? (
        <section className="run-section">
          <div className="run-section-head">
            <span>Background chats</span>
            <span>{activeJobs.length}</span>
          </div>
          {activeJobs.map((job) => (
            <div className="run-row" key={job.id}>
              <div className="grow">
                <div className="run-title">{job.prompt}</div>
                <div className="run-meta">
                  {job.status} · {elapsed(job.created_at)}
                </div>
              </div>
              <button
                className="btn btn-sm"
                disabled={!!busy}
                onClick={() => void act(`job-${job.id}`, () => onStopJob(job.id))}
              >
                Stop
              </button>
            </div>
          ))}
        </section>
      ) : null}

      {activeAgents.length ? (
        <section className="run-section">
          <div className="run-section-head">
            <span>Mesh agents</span>
            <span>{activeAgents.length}</span>
          </div>
          {activeAgents.map((agent) => (
            <div className="run-row" key={agent.id}>
              <div className="grow">
                <div className="run-title">{agent.agent}</div>
                <div className="run-meta">
                  {agent.project_id} · {elapsed(agent.started_at)}
                </div>
              </div>
            </div>
          ))}
          <div className="run-note">Pause all work stops mesh agents too.</div>
        </section>
      ) : null}

      {!runs.length && !activeJobs.length && !activeAgents.length ? (
        <div className="run-empty">Nothing running. The console is clear.</div>
      ) : null}

      {paused ? (
        <div className="run-paused">
          New task runs, background chats and mesh agents are blocked until you resume.
        </div>
      ) : null}
    </aside>
  );
}
