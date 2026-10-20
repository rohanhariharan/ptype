import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { useModels } from "../lib/useEngine";

export const THEMES: { id: string; name: string; mode: "dark" | "light"; colors: string[] }[] = [
  // dark
  { id: "ember", name: "Ember", mode: "dark", colors: ["#ffb59e", "#ffe2a0", "#b7f0c8", "#a6e8ff", "#c3b8ff"] },
  { id: "aurora", name: "Aurora", mode: "dark", colors: ["#9ef0d8", "#a6e8ff", "#b7f0c8", "#8fd8ff", "#a6c8ff"] },
  { id: "sakura", name: "Sakura", mode: "dark", colors: ["#ffc2d4", "#ffe2a0", "#ffd0e0", "#c3b8ff", "#ff9ec4"] },
  { id: "tide", name: "Tide", mode: "dark", colors: ["#a6e8ff", "#b7f0c8", "#9ad0ff", "#c3b8ff", "#a6b8ff"] },
  { id: "sunset", name: "Sunset", mode: "dark", colors: ["#ffb59e", "#ffd0a0", "#ffc2d4", "#ff9ec4", "#ffb0a0"] },
  { id: "midnight", name: "Midnight", mode: "dark", colors: ["#a6c8ff", "#b0b8ff", "#8fd8ff", "#9aa0ff", "#c3b8ff"] },
  // light
  { id: "daylight", name: "Daylight", mode: "light", colors: ["#7cc4ff", "#9ef0d8", "#a6e8ff", "#c3b8ff", "#8fd8ff"] },
  { id: "paper", name: "Paper", mode: "light", colors: ["#d8b48a", "#e8c8a0", "#c8d8b0", "#e0b8a0", "#f0d8b8"] },
  { id: "aurora-light", name: "Aurora Light", mode: "light", colors: ["#9ef0d8", "#a6e8ff", "#b7f0c8", "#8fd8ff", "#a6c8ff"] },
  { id: "forest-light", name: "Forest Light", mode: "light", colors: ["#b7f0c8", "#9ef0d8", "#d8f5b0", "#a6e8c0", "#c8f0d8"] },
  { id: "sand-light", name: "Sand Light", mode: "light", colors: ["#d8b48a", "#e8c8a0", "#c8d8b0", "#e0b8a0", "#f0d8b8"] },
  { id: "minimal", name: "Minimal", mode: "light", colors: ["#ffffff", "#f7f5ef", "#111111", "#f7f5ef", "#111111"] },
];

const KINDS = ["ollama", "openai", "anthropic"];

const LAYOUTS: { id: string; name: string; note: string }[] = [
  { id: "comfortable", name: "Comfortable", note: "cards, soft depth" },
  { id: "ledger", name: "Ledger", note: "rows, hairlines, compact" },
  { id: "broadsheet", name: "Broadsheet", note: "editorial grid, rules" },
];

export default function Settings({
  engine,
  base,
  onBase,
  theme,
  onTheme,
  layout,
  onLayout,
  onModels,
  onClose,
}: {
  engine: EngineState;
  base: string;
  onBase: (url: string) => void;
  theme: string;
  onTheme: (id: string) => void;
  layout: string;
  onLayout: (id: string) => void;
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

  useEffect(() => setUrl(base), [base]);
  useEffect(() => {
    setKind(provider.kind);
    setPurl(provider.url);
    setModel(provider.model);
  }, [provider.kind, provider.url, provider.model]);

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

          {/* layout ------------------------------------------------------ */}
          <div className="set-block">
            <span className="kicker">Layout</span>
            <div className="set-note">
              Same data, three shells. This is a live design lab — flip it and see which one feels right.
            </div>
            <div className="set-row" style={{ gap: 8, flexWrap: "wrap" }}>
              {LAYOUTS.map((l) => (
                <button
                  key={l.id}
                  className={`btn btn-sm${layout === l.id ? " btn-primary" : ""}`}
                  onClick={() => onLayout(l.id)}
                  title={l.note}
                >
                  {l.name}
                </button>
              ))}
            </div>
            <div className="set-note">
              {LAYOUTS.find((l) => l.id === layout)?.note ?? ""}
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
                    aria-label={`${t.name} — ${t.mode} theme`}
                  >
                    <span
                      className="half grad"
                      style={{ background: `conic-gradient(from 0deg, ${t.colors.join(", ")}, ${t.colors[0]})` }}
                    />
                    <span className={`half mode ${t.mode}`} />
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
