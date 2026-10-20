import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { McpServerStatus, MemoryLevel, MemoryLevelRow } from "../lib/types";
import type { EngineState } from "../lib/useEngine";

const TOOLS = [
  ["list_projects", "every project with its tasks and progress"],
  ["list_requests", "pending and completed requests across projects"],
  ["create_project", "file a new project from a description"],
  ["create_request", "add a task to a project"],
  ["run_task", "run the agent on a task and commit to git"],
  ["timeline", "recent changes the agent made"],
  ["diagnostics", "real compiler errors for a file, via the language server"],
  ["ask", "answer a question grounded in your projects"],
  ["get_provider", "the active model provider and endpoint"],
];

export default function MCPs({ engine }: { engine: EngineState }) {
  const mcp = engine.config?.mcp ?? "http://localhost:8787/mcp";
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const [servers, setServers] = useState<McpServerStatus[]>([]);
  const [levels, setLevels] = useState<MemoryLevelRow[]>([]);
  const [levelNote, setLevelNote] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<"stdio" | "http">("stdio");
  const [command, setCommand] = useState("");
  const [url, setUrl] = useState("");
  const [headers, setHeaders] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadServers() {
    try {
      const r = await api.mcps();
      setServers(r.servers);
    } catch {
      /* engine may be starting */
    }
  }

  async function loadLevels() {
    try {
      const r = await api.memoryLevels();
      setLevels(r.levels);
    } catch {
      /* engine may be starting */
    }
  }

  useEffect(() => {
    void loadServers();
    void loadLevels();
  }, []);

  async function changeLevel(agent: string, level: MemoryLevel) {
    setBusy(true);
    setLevelNote(null);
    try {
      const r = await api.setMemoryLevel(agent, level);
      setLevels(r.levels);
      setLevelNote(`${agent} → ${level}`);
    } catch (e) {
      setLevelNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function consult(tool: string) {
    try {
      await api.consultMcp(tool);
      setNote(`consulted ${tool}`);
      engine.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  }

  async function addServer() {
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    setNote(null);
    try {
      let parsedHeaders: Record<string, string> | undefined;
      if (transport === "http" && headers.trim()) {
        parsedHeaders = JSON.parse(headers) as Record<string, string>;
      }
      if (transport === "stdio") {
        const parts = command.trim().split(/\s+/).filter(Boolean);
        if (!parts.length) throw new Error("command required");
        const r = await api.addMcp({ name: n, command: parts[0], args: parts.slice(1) });
        setServers(r.servers);
        setCommand("");
      } else {
        if (!url.trim()) throw new Error("url required");
        const r = await api.addMcp({ name: n, url: url.trim(), headers: parsedHeaders });
        setServers(r.servers);
        setUrl("");
      }
      setName("");
      setHeaders("");
      engine.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeServer(server: string) {
    setBusy(true);
    try {
      const r = await api.removeMcp(server);
      setServers(r.servers);
      engine.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggleServer(server: McpServerStatus) {
    setBusy(true);
    try {
      const r = await api.toggleMcp(server.name, !server.enabled);
      setServers(r.servers);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-inner stack">
      <h1 className="page-title">MCPs</h1>

      <div className="panel pad stack sm">
        <div className="toolbar">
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
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>External servers</h2>
          <span style={{ flex: 1 }} />
          <button className="btn btn-sm" disabled={busy} onClick={() => void loadServers()}>Refresh</button>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: -6 }}>
          Servers Pip can call (ptype as an MCP client). Tools appear as <span className="mono">mcp__server__tool</span>.
        </p>

        <div className="panel pad stack sm">
          <div className="toolbar">
            <input
              className="input"
              style={{ width: 150 }}
              placeholder="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <select
              className="input select"
              value={transport}
              onChange={(e) => setTransport(e.target.value as "stdio" | "http")}
            >
              <option value="stdio">stdio</option>
              <option value="http">http</option>
            </select>
            {transport === "stdio" ? (
              <input
                className="input"
                style={{ flex: 1, minWidth: 240 }}
                placeholder="npx -y @modelcontextprotocol/server-filesystem /tmp"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
              />
            ) : (
              <input
                className="input"
                style={{ flex: 1, minWidth: 240 }}
                placeholder="https://example.com/mcp"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            )}
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void addServer()}>
              Add
            </button>
          </div>
          {transport === "http" ? (
            <input
              className="input"
              placeholder='headers JSON (optional), e.g. {"Authorization":"Bearer ${TOKEN}"}'
              value={headers}
              onChange={(e) => setHeaders(e.target.value)}
            />
          ) : null}
        </div>

        {servers.length === 0 ? (
          <div className="panel empty">No external MCP servers yet.</div>
        ) : (
          <div className="rows">
            {servers.map((s) => (
              <div className="rowline" key={s.name}>
                <span className="tool-tag">{s.name}</span>
                <span className={`pill ${s.connected ? "ok" : s.error ? "warn" : ""}`}>{s.transport}</span>
                <div className="grow">
                  <div className="d" style={{ marginTop: 0 }}>
                    {!s.enabled ? "disabled" : s.error ? s.error : s.connected ? `${s.toolCount} tools` : "connecting…"}
                  </div>
                </div>
                <button className="btn btn-sm" disabled={busy} onClick={() => void toggleServer(s)}>
                  {s.enabled ? "Disable" : "Enable"}
                </button>
                <button className="btn btn-sm" disabled={busy} onClick={() => void removeServer(s.name)}>Remove</button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="stack">
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>Memory access</h2>
          <span style={{ flex: 1 }} />
          <button className="btn btn-sm" disabled={busy} onClick={() => void loadLevels()}>Refresh</button>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: -6 }}>
          <b>superbot</b> — rwcd · <b>subbot</b> — rwc · <b>nobot</b> — r
        </p>
        {levels.length === 0 ? (
          <div className="panel empty">No agents yet — connect one and its level appears here.</div>
        ) : (
          <div className="rows">
            {levels.map((row) => (
              <div className="rowline" key={row.agent}>
                <span className="tool-tag">{row.agent}</span>
                <div className="grow">
                  <div className="d" style={{ marginTop: 0 }}>
                    {row.level === "superbot" ? "read · write · create · delete" : row.level === "subbot" ? "read · write · create" : "read only"}
                  </div>
                </div>
                <select
                  className="input select"
                  value={row.level}
                  disabled={busy}
                  onChange={(e) => void changeLevel(row.agent, e.target.value as MemoryLevel)}
                >
                  <option value="superbot">superbot</option>
                  <option value="subbot">subbot</option>
                  <option value="nobot">nobot</option>
                </select>
              </div>
            ))}
          </div>
        )}
        {levelNote ? <div className="faint" style={{ fontSize: 12.5 }}>{levelNote}</div> : null}
      </section>

      <section className="stack">
        <h2 style={{ fontSize: 22 }}>Tools</h2>
        <div className="rows">
          {TOOLS.map(([toolName, desc]) => (
            <div className="rowline" key={toolName}>
              <span className="tool-tag">{toolName}</span>
              <div className="grow"><div className="d" style={{ marginTop: 0 }}>{desc}</div></div>
              <button className="btn btn-sm" onClick={() => void consult(toolName)}>Consult</button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
