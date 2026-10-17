import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { Config, ModelsResp } from "../lib/types";

/** First-run (and on-demand) model setup: choose where Pip's brain runs.
 *  Ollama is one option among three — never a requirement. */

type Kind = "ollama" | "openai" | "anthropic";

const OPTIONS: Array<{ kind: Kind; name: string; blurb: string; url: string; model: string; needsKey: boolean }> = [
  {
    kind: "ollama",
    name: "Local",
    blurb: "Runs on this machine with Ollama. Private, free, nothing leaves the box.",
    url: "http://localhost:11434",
    model: "llama3.2",
    needsKey: false,
  },
  {
    kind: "openai",
    name: "OpenAI-compatible",
    blurb: "Any OpenAI-style API — OpenAI, OpenRouter, Groq, a local gateway.",
    url: "https://api.openai.com",
    model: "gpt-4o-mini",
    needsKey: true,
  },
  {
    kind: "anthropic",
    name: "Anthropic",
    blurb: "Claude, directly. Strong at long, careful work.",
    url: "https://api.anthropic.com",
    model: "claude-sonnet-4-5",
    needsKey: true,
  },
];

export default function ConnectModel({
  config,
  models,
  onSaved,
  onClose,
}: {
  config: Config | null;
  models: ModelsResp | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const current = (models?.provider.kind ?? config?.kind ?? "ollama") as Kind;
  const [kind, setKind] = useState<Kind>(current);
  const [url, setUrl] = useState(models?.provider.url || config?.url || OPTIONS[0].url);
  const [model, setModel] = useState(models?.provider.model || config?.model || OPTIONS[0].model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const opt = OPTIONS.find((o) => o.kind === kind) ?? OPTIONS[0];

  function pick(k: Kind) {
    const o = OPTIONS.find((x) => x.kind === k) ?? OPTIONS[0];
    setKind(k);
    setUrl(o.url);
    setModel(o.model);
    setNote(null);
    setOk(null);
  }

  async function save() {
    setBusy(true);
    setNote(null);
    setOk(null);
    try {
      await api.setProvider({ kind, url, model, apiKey: apiKey || undefined });
      const m = await api.models();
      const live = m.models.length > 0;
      setOk(live);
      const rec = m.recommended.slice(0, 3);
      setNote(
        live
          ? `connected — ${m.models.length} model${m.models.length === 1 ? "" : "s"} available`
          : kind === "ollama"
            ? "saved, but nothing answered on that address. Is Ollama running?"
            : "saved, but the endpoint didn't list any models. Check the key and URL.",
      );
      if (!live && rec.length && !m.models.includes(model)) setNote((n) => `${n}  Try: ${rec.join(", ")}`);
      onSaved();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Connect a model</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="modal-body">
          <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0 }}>
            Pip needs a model to think with. Bring your own — local or hosted.
          </p>

          <div className="grid-3">
            {OPTIONS.map((o) => (
              <button key={o.kind} className={`conn-card${kind === o.kind ? " on" : ""}`} onClick={() => pick(o.kind)}>
                <span className="conn-name">{o.name}</span>
                <span className="conn-blurb">{o.blurb}</span>
              </button>
            ))}
          </div>

          <div className="hr" />

          <div className="set-block">
            <span className="kicker">{opt.name}</span>
            <div className="set-row">
              <input
                className="input mono"
                style={{ flex: 1, minWidth: 220, fontSize: 12.5 }}
                placeholder="base url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                aria-label="base url"
              />
              <input
                className="input mono"
                style={{ minWidth: 180, fontSize: 12.5 }}
                placeholder="model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                aria-label="model"
              />
            </div>
            {opt.needsKey ? (
              <div className="set-row">
                <input
                  className="input"
                  type="password"
                  style={{ flex: 1, minWidth: 220 }}
                  placeholder="api key"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  aria-label="api key"
                />
              </div>
            ) : (
              <div className="set-note">
                Needs <span className="mono">ollama serve</span> running locally —{" "}
                <span className="mono">ollama pull {model}</span> to fetch a model. Nothing is required if you pick a hosted option instead.
              </div>
            )}
            <div className="set-row">
              <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>
                {busy ? "Testing…" : "Save & test"}
              </button>
              {ok === true ? <span className="pill ok">reachable</span> : null}
              {ok === false ? <span className="pill err">no response</span> : null}
            </div>
            {note ? <div className="set-note">{note}</div> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
