import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { RagStatus } from "../lib/types";

export default function VectorDatabases() {
  const [status, setStatus] = useState<RagStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void api.ragStatus().then(setStatus).catch(() => {});
  }, []);

  async function build() {
    setBusy(true);
    setNote(null);
    try {
      const out = await api.ragIndex();
      setStatus(out.status);
      setNote("index rebuilt");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-inner stack">
      <h1 className="page-title">Vector Databases</h1>

      <div className="panel pad stack sm">
        <div className="toolbar">
          <span className="pill ok">local</span>
          <span className="pill">{status?.embedded ? "embedded" : "keyword only"}</span>
          <span style={{ flex: 1 }} />
          <button className="btn btn-sm" disabled={busy} onClick={() => void build()}>
            {busy ? "indexing…" : "Rebuild index"}
          </button>
        </div>
        <p className="muted" style={{ fontSize: 13.5 }}>
          One local SQLite file next to the ledger. Vectors are produced by{" "}
          {status?.model ?? "nomic-embed-text"} through Ollama; nothing is sent to an embedding API.
        </p>
        {note ? <div className="faint" style={{ fontSize: 12.5 }}>{note}</div> : null}
      </div>

      <div className="grid-2">
        <div className="panel pad stack sm">
          <div className="kicker">backend</div>
          <div className="rows">
            <div className="rowline">
              <span className="mono">SQLite · local file</span>
              <span className="pill ok">live</span>
            </div>
            <div className="rowline">
              <span className="mono">vectors</span>
              <span className="pill">{status?.chunks ?? 0}</span>
            </div>
            <div className="rowline">
              <span className="mono">files</span>
              <span className="pill">{status?.files ?? 0}</span>
            </div>
          </div>
        </div>

        <div className="panel pad stack sm">
          <div className="kicker">embeddings</div>
          <div className="rows">
            <div className="rowline">
              <span className="mono">{status?.model ?? "nomic-embed-text"}</span>
              <span className="pill">{status?.embedded ? "via Ollama" : "unavailable"}</span>
            </div>
            <div className="rowline">
              <span className="mono">last indexed</span>
              <span className="pill">
                {status?.lastIndexed ? new Date(status.lastIndexed).toLocaleString() : "never"}
              </span>
            </div>
            <div className="rowline">
              <span className="mono">projects</span>
              <span className="pill">{status?.projects ?? 0}</span>
            </div>
          </div>
        </div>
      </div>

      <section className="stack">
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>Collections</h2>
          <span style={{ flex: 1 }} />
          <span className="faint" style={{ fontSize: 12.5 }}>
            {status?.chunks ?? 0} vectors · {status?.files ?? 0} documents
          </span>
        </div>
        {status?.chunks ? (
          <div className="rows">
            <div className="rowline">
              <span className="mono">workspace chunks</span>
              <div className="grow">
                <div className="d" style={{ marginTop: 0 }}>file passages with line ranges</div>
              </div>
              <span className="pill ok">{status.chunks}</span>
            </div>
          </div>
        ) : (
          <div className="panel empty">No vectors yet — hit Rebuild index.</div>
        )}
      </section>
    </div>
  );
}
