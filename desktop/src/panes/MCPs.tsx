import { useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";

const TOOLS = [
  ["list_projects", "every project with its tasks and progress"],
  ["list_requests", "pending and completed requests across projects"],
  ["create_project", "file a new project from a description"],
  ["create_request", "add a task to a project"],
  ["run_task", "run the agent on a task and commit to git"],
  ["timeline", "recent changes the device and agent made"],
  ["diagnostics", "real compiler errors for a file, via the language server"],
  ["ask", "answer a question grounded in your projects"],
  ["get_provider", "the active model provider and endpoint"],
];

export default function MCPs({ engine }: { engine: EngineState }) {
  const mcp = engine.config?.mcp ?? "http://localhost:8787/mcp";
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function consult(name: string) {
    try {
      await api.consultMcp(name);
      setNote(`consulted ${name}`);
      engine.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="page-inner stack">
      <div className="panel pad stack sm">
        <div className="toolbar">
          <span className="kicker">mcp server</span>
          <span className="pill ok">json-rpc 2.0 over http</span>
        </div>
        <div className="toolbar">
          <span className="mono" style={{ color: "var(--r4)", fontSize: 13 }}>{mcp}</span>
          <button
            className="btn btn-sm"
            onClick={() => {
              void navigator.clipboard?.writeText(mcp);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? "copied" : "Copy"}
          </button>
        </div>
        <p className="muted" style={{ fontSize: 13.5 }}>
          Any agent — Claude Code, opencode, Codex — can drive ptype through this endpoint.
        </p>
        {note ? <div className="faint" style={{ fontSize: 12.5 }}>{note}</div> : null}
      </div>

      <section className="stack">
        <h2 style={{ fontSize: 22 }}>Tools</h2>
        <div className="rows">
          {TOOLS.map(([name, desc]) => (
            <div className="rowline" key={name}>
              <span className="tool-tag">{name}</span>
              <div className="grow"><div className="d" style={{ marginTop: 0 }}>{desc}</div></div>
              <button className="btn btn-sm" onClick={() => void consult(name)}>Consult</button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
