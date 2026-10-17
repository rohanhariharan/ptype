import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { useModels } from "../lib/useEngine";

const KINDS = ["ollama", "openai", "anthropic"];

export default function Providers({ engine }: { engine: EngineState }) {
  const { models, reload } = useModels();
  const provider = models?.provider ?? { kind: engine.config?.kind ?? "ollama", url: engine.config?.url ?? "", model: engine.config?.model ?? "" };

  const [kind, setKind] = useState(provider.kind);
  const [url, setUrl] = useState(provider.url);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setKind(provider.kind);
    setUrl(provider.url);
  }, [provider.kind, provider.url]);

  async function apply(model?: string) {
    setBusy(true);
    setNote(null);
    try {
      await api.setProvider({ kind, url, model: model ?? provider.model, apiKey: apiKey || undefined });
      setApiKey("");
      reload();
      engine.refresh();
      setNote("provider updated");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const list = models?.models ?? [];
  const recommended = models?.recommended ?? [];

  return (
    <div className="page-inner stack">
      <h1 className="page-title">Providers</h1>

      <div className="panel pad stack sm">
        <div className="toolbar">
          <span className="pill ok">{provider.kind}</span>
          <span className="hash" style={{ fontSize: 13 }}>{provider.model || "—"}</span>
          {models ? <span className="faint" style={{ fontSize: 12 }}>· {models.contextLength}-token context</span> : null}
        </div>
        <div className="hr" />
        <div className="toolbar">
          <select className="input select" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="base url" value={url} onChange={(e) => setUrl(e.target.value)} />
          <input className="input" type="password" placeholder="api key (optional)" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void apply()}>Apply</button>
        </div>
        {note ? <div className="faint" style={{ fontSize: 12.5 }}>{note}</div> : null}
      </div>

      <section className="stack">
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>Models</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn btn-sm" onClick={reload}>Refresh</button>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: -6 }}>
          Runs work best on a capable model — roughly 7B+ locally, or a hosted model. Tiny models often produce work the
          test-and-fix pass can't rescue.
        </p>
        {list.length === 0 ? (
          <div className="panel empty">No models reported. Is the provider running (e.g. <b>ollama serve</b>)?</div>
        ) : (
          <div className="rows">
            {list.map((m) => {
              const active = m === provider.model;
              const rec = recommended.includes(m);
              return (
                <div key={m} className="rowline">
                  <span className={`tick ${active ? "on" : ""}`}>{active ? "✓" : ""}</span>
                  <div className="grow"><div className="t mono">{m}</div></div>
                  {rec ? <span className="pill ok">recommended</span> : null}
                  <button className="btn btn-sm" disabled={busy || active} onClick={() => void apply(m)}>{active ? "active" : "Use"}</button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
