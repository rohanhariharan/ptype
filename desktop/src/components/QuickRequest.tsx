import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { Project } from "../lib/types";

/** Capture one request from anywhere. It lands in the selected project's
 *  pending queue and can be run immediately from Requests or Overview. */
export default function QuickRequest({
  projects,
  defaultProject,
  onClose,
  onCreated,
  onTalk,
  onAskPip,
}: {
  projects: Project[];
  defaultProject?: string | null;
  onClose: () => void;
  onCreated: (projectId: string) => void;
  onTalk: () => void;
  onAskPip?: (prompt: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(defaultProject || projects[0]?.id || "");
  const [resultPath, setResultPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit() {
    const value = title.trim();
    const path = resultPath.trim();
    if (!value || !path || !projectId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.createRequests([{ project_id: projectId, title: value, result_path: path }]);
      onCreated(projectId);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>File a request</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="modal-body">
          <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>
            One concrete piece of work Typecode can pick up. It joins the project&apos;s queue.
          </p>

          {projects.length === 0 ? (
            <div className="panel empty" style={{ display: "grid", gap: 12, justifyItems: "center" }}>
              <span>No projects yet. Ask Typecode to shape one in Talk first.</span>
              <button className="btn btn-primary btn-sm" onClick={onTalk}>
                Open Talk
              </button>
            </div>
          ) : (
            <div className="stack sm">
              <input
                className="input"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void submit();
                }}
                placeholder="What needs doing?"
                aria-label="Request title"
              />
              <select
                className="input select"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                aria-label="Project"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <div className="toolbar">
                <input
                  className="input grow"
                  style={{ flex: 1 }}
                  value={resultPath}
                  onChange={(e) => setResultPath(e.target.value)}
                  placeholder="Result path — a file or folder"
                  aria-label="Result path"
                />
                <button
                  className="btn btn-sm"
                  disabled={!title.trim()}
                  onClick={() => {
                    const project = projects.find((p) => p.id === projectId);
                    const prompt = `Suggest one file or folder path for the request "${title.trim() || "this request"}" in the project "${project?.title ?? ""}". Reply with only the path.`;
                    onAskPip?.(prompt);
                  }}
                  title="Ask Typecode where this result should live"
                >
                  Ask Typecode
                </button>
              </div>
              <span className="faint" style={{ fontSize: 12 }}>
                Required. The finished work lands here — a file or a folder.
              </span>
            </div>
          )}

          {error ? (
            <div className="panel" style={{ padding: 12, color: "var(--ember)" }}>
              {error}
            </div>
          ) : null}

          <div className="toolbar">
            <span className="faint" style={{ fontSize: 12 }}>
              <span className="keycap">⌘N</span> anywhere in Typecode
            </span>
            <span className="spacer" style={{ flex: 1 }} />
            <button className="btn btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn btn-primary btn-sm"
              disabled={!title.trim() || !resultPath.trim() || !projectId || busy}
              onClick={() => void submit()}
            >
              {busy ? "Filing…" : "Add request"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
