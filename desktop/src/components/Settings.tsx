import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { useModels } from "../lib/useEngine";

export const THEMES = [
  { id: "ember", name: "Ember", colors: ["#ffb59e", "#ffe2a0", "#b7f0c8", "#a6e8ff", "#c3b8ff"] },
  { id: "aurora", name: "Aurora", colors: ["#9ef0d8", "#a6e8ff", "#b7f0c8", "#8fd8ff", "#a6c8ff"] },
  { id: "sakura", name: "Sakura", colors: ["#ffc2d4", "#ffe2a0", "#ffd0e0", "#c3b8ff", "#ff9ec4"] },
  { id: "tide", name: "Tide", colors: ["#a6e8ff", "#b7f0c8", "#9ad0ff", "#c3b8ff", "#a6b8ff"] },
  { id: "mono", name: "Mono", colors: ["#d8dee8", "#aab2c0", "#cfd6e2", "#8f98a8", "#b7bec9"] },
  { id: "minimal", name: "Minimal", colors: ["#ffffff", "#f7f5ef", "#111111", "#f7f5ef", "#111111"] },
];

const KINDS = ["ollama", "openai", "anthropic"];

export default function Settings({
  engine,
  base,
  onBase,
  theme,
  onTheme,
  onModels,
  onClose,
}: {
  engine: EngineState;
  base: string;
  onBase: (url: string) => void;
  theme: string;
  onTheme: (id: string) => void;
  onModels: () => void;
  onClose: () => void;
}) {
  const { models, reload } = useModels();
  const provider = models?.provider ?? {
    kind: engine.config?.kind ?? "ollama",
    url: engine.config?.url ?? "",
    model: engine.config?.model ?? "",
  };

  const [url, setUrl] = useState(base);
  const [kind, setKind] = useState(provider.kind);
  const [purl, setPurl] = useState(provider.url);
  const [model, setModel] = useState(provider.model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [sparkLink, setSparkLink] = useState("");
  const [proLink, setProLink] = useState("");
  const [linksNote, setLinksNote] = useState<string | null>(null);

  useEffect(() => setUrl(base), [base]);
  useEffect(() => {
    setKind(provider.kind);
    setPurl(provider.url);
    setModel(provider.model);
  }, [provider.kind, provider.url, provider.model]);

  useEffect(() => {
    void api
      .billing()
      .then((b) => {
        setSparkLink(b.plans.find((p) => p.id === "spark")?.checkout ?? "");
        setProLink(b.plans.find((p) => p.id === "pro")?.checkout ?? "");
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function applyProvider() {
    setBusy(true);
    setNote(null);
    try {
      await api.setProvider({ kind, url: purl, model, apiKey: apiKey || undefined });
      setApiKey("");
      reload();
      engine.refresh();
      setNote("model endpoint updated");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveLinks() {
    setBusy(true);
    setLinksNote(null);
    try {
      await api.setCheckoutLinks({ spark: sparkLink, pro: proLink });
      setLinksNote("checkout links saved");
    } catch (e) {
      setLinksNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const modelOnline = (models?.models.length ?? 0) > 0;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Settings</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="modal-body">
          {/* connection ------------------------------------------------- */}
          <div className="set-block">
            <span className="kicker">Connection</span>
            <div className="set-row">
              <span className={`led ${engine.online ? "on" : "off"}`} />
              <span className={`pill ${engine.online ? "ok" : "err"}`}>{engine.online ? "online" : "offline"}</span>
              <span className="set-note">ptype engine on this machine</span>
            </div>
            <div className="set-row">
              <input
                className="input mono"
                style={{ flex: 1, minWidth: 240, fontSize: 12.5 }}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onBase(url)}
              />
              <button className="btn btn-primary btn-sm" onClick={() => onBase(url)}>Save</button>
            </div>
          </div>

          <div className="hr" />

          {/* model endpoint --------------------------------------------- */}
          <div className="set-block">
            <span className="kicker">Model endpoint</span>
            <div className="set-row">
              <span className={`led ${modelOnline ? "on" : "off"}`} />
              <span className={`pill ${modelOnline ? "ok" : "err"}`}>{modelOnline ? "reachable" : "unreachable"}</span>
              <span className="mono" style={{ fontSize: 12.5, color: "var(--r4)" }}>{provider.kind}:{provider.url}</span>
              <span className="set-note">· {provider.model || "no model"}</span>
            </div>
            <div className="set-row">
              <select className="input select" value={kind} onChange={(e) => setKind(e.target.value)}>
                {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="base url" value={purl} onChange={(e) => setPurl(e.target.value)} />
              <select className="input select" style={{ flex: 1, minWidth: 160 }} value={model} onChange={(e) => setModel(e.target.value)}>
                {!models?.models.includes(model) && model ? <option value={model}>{model}</option> : null}
                {(models?.models ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <input className="input" type="password" style={{ width: 150 }} placeholder="api key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void applyProvider()}>Apply</button>
            </div>
            {note ? <div className="set-note">{note}</div> : null}
            <div className="set-row">
              <button className="btn btn-sm" onClick={onModels}>
                Connect a model…
              </button>
              <span className="set-note">local (Ollama) or hosted (OpenAI / Anthropic)</span>
            </div>
          </div>

          <div className="hr" />

          {/* checkout links --------------------------------------------- */}
          <div className="set-block">
            <span className="kicker">Checkout links</span>
            <div className="set-note">
              Stripe Payment Links opened by the Account modal's Upgrade buttons. Paste the public <span className="mono">https://buy.stripe.com/…</span> URLs.
              Set the same values as <span className="mono">NEXT_PUBLIC_STRIPE_SPARK</span> / <span className="mono">_PRO</span> for the website.
            </div>
            <div className="set-row">
              <span className="mono faint" style={{ width: 56 }}>Spark</span>
              <input
                className="input mono"
                style={{ flex: 1, minWidth: 240, fontSize: 12.5 }}
                placeholder="https://buy.stripe.com/…"
                value={sparkLink}
                onChange={(e) => setSparkLink(e.target.value)}
              />
            </div>
            <div className="set-row">
              <span className="mono faint" style={{ width: 56 }}>Pro</span>
              <input
                className="input mono"
                style={{ flex: 1, minWidth: 240, fontSize: 12.5 }}
                placeholder="https://buy.stripe.com/…"
                value={proLink}
                onChange={(e) => setProLink(e.target.value)}
              />
            </div>
            <div className="set-row">
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void saveLinks()}>Save</button>
              {linksNote ? <span className="set-note">{linksNote}</span> : null}
            </div>
          </div>

          <div className="hr" />

          {/* appearance -------------------------------------------------- */}
          <div className="set-block">
            <span className="kicker">Appearance</span>
            <div className="themes">
              {THEMES.map((t) => (
                <div key={t.id} className="theme-cell">
                  <button
                    className={`theme-swatch ${theme === t.id ? "on" : ""}`}
                    onClick={() => onTheme(t.id)}
                    aria-label={`${t.name} theme`}
                  >
                    <span
                      className="fill"
                      style={{ background: `conic-gradient(from 0deg, ${t.colors.join(", ")}, ${t.colors[0]})` }}
                    />
                  </button>
                  <span className="theme-name">{t.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
