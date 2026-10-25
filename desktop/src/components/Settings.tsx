import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { useModels } from "../lib/useEngine";
import { LegalDocument } from "./Legal";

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
  { id: "comfortable", name: "Comfortable", note: "cards and soft depth" },
  { id: "ledger", name: "Ledger", note: "rows, hairlines, compact" },
  { id: "broadsheet", name: "Broadsheet", note: "editorial grid and rules" },
];

type Section = "general" | "model" | "appearance" | "legal";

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

  const [section, setSection] = useState<Section>("general");
  const [url, setUrl] = useState(base);
  const [kind, setKind] = useState(provider.kind);
  const [purl, setPurl] = useState(provider.url);
  const [model, setModel] = useState(provider.model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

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
      setNote("Model endpoint updated.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function resetEverything() {
    try {
      await api.clearAll();
      setConfirmReset(false);
      setNote("All projects cleared.");
      engine.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  }

  const modelOnline = (models?.models.length ?? 0) > 0;
  const darkThemes = THEMES.filter((t) => t.mode === "dark");
  const lightThemes = THEMES.filter((t) => t.mode === "light");

  function themes(list: typeof THEMES) {
    return (
      <div className="settings-themes">
        {list.map((t) => (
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
    );
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel settings-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2>Settings</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close settings">
            ✕
          </button>
        </div>

        <div className="settings-body">
          <nav className="settings-nav" aria-label="Settings sections">
            <button className={section === "general" ? "on" : ""} onClick={() => setSection("general")}>
              General
            </button>
            <button className={section === "model" ? "on" : ""} onClick={() => setSection("model")}>
              Model
            </button>
            <button className={section === "appearance" ? "on" : ""} onClick={() => setSection("appearance")}>
              Appearance
            </button>
            <button className={section === "legal" ? "on" : ""} onClick={() => setSection("legal")}>
              Legal
            </button>
            <div className="settings-version">
              Motif 1.1.0
              <span>local-first</span>
            </div>
          </nav>

          <div className="settings-pane">
            {section === "general" ? (
              <>
                <section className="settings-section">
                  <h3>Engine</h3>
                  <p className="settings-desc">The local ptype engine Motif talks to.</p>
                  <div className="settings-status">
                    <span className={`pill ${engine.online ? "ok" : "err"}`}>{engine.online ? "online" : "offline"}</span>
                    <span className="settings-note">{engine.online ? "connected on this machine" : "no answer from the engine"}</span>
                  </div>
                  <div className="settings-field">
                    <label htmlFor="settings-base">Base URL</label>
                    <div className="settings-inline">
                      <input
                        id="settings-base"
                        className="input mono"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && onBase(url)}
                      />
                      <button className="btn btn-sm" onClick={() => onBase(url)}>Save</button>
                    </div>
                  </div>
                </section>

                <div className="settings-rule" />

                <section className="settings-section">
                  <h3>Layout</h3>
                  <p className="settings-desc">Same data, three ways to hold it. Changes are live.</p>
                  <div className="settings-layouts">
                    {LAYOUTS.map((l) => (
                      <button
                        key={l.id}
                        className={`settings-layout${layout === l.id ? " on" : ""}`}
                        onClick={() => onLayout(l.id)}
                      >
                        <strong>{l.name}</strong>
                        <span>{l.note}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <div className="settings-rule" />

                <section className="settings-section">
                  <h3>Data</h3>
                  <p className="settings-desc">Projects, requests and the timeline live on this machine. Clearing them cannot be undone.</p>
                  {confirmReset ? (
                    <div className="settings-inline">
                      <button className="btn btn-sm" onClick={() => setConfirmReset(false)}>Cancel</button>
                      <button className="btn btn-sm" style={{ color: "var(--ember)" }} onClick={() => void resetEverything()}>
                        Clear everything
                      </button>
                    </div>
                  ) : (
                    <button className="btn btn-sm" onClick={() => setConfirmReset(true)}>Clear all projects</button>
                  )}
                </section>
              </>
            ) : null}

            {section === "model" ? (
              <>
                <section className="settings-section">
                  <h3>Model endpoint</h3>
                  <p className="settings-desc">Where Pip sends its turns. Local Ollama, or a hosted API.</p>
                  <div className="settings-status">
                    <span className={`pill ${modelOnline ? "ok" : "err"}`}>{modelOnline ? "reachable" : "unreachable"}</span>
                    <span className="settings-note">{provider.model || "no model selected"}</span>
                  </div>

                  <div className="settings-grid">
                    <label className="settings-field">
                      <span>Provider</span>
                      <select className="input select" value={kind} onChange={(e) => setKind(e.target.value)}>
                        {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                      </select>
                    </label>
                    <label className="settings-field">
                      <span>Model</span>
                      <select className="input select" value={model} onChange={(e) => setModel(e.target.value)}>
                        {!models?.models.includes(model) && model ? <option value={model}>{model}</option> : null}
                        {(models?.models ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </label>
                    <label className="settings-field span-2">
                      <span>Base URL</span>
                      <input className="input mono" value={purl} onChange={(e) => setPurl(e.target.value)} />
                    </label>
                    <label className="settings-field span-2">
                      <span>API key</span>
                      <input
                        className="input"
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={provider.kind === "ollama" ? "not needed for local Ollama" : "optional"}
                      />
                    </label>
                  </div>

                  <div className="settings-actions">
                    <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void applyProvider()}>
                      {busy ? "applying…" : "Apply changes"}
                    </button>
                    {note ? <span className="settings-note">{note}</span> : null}
                  </div>
                </section>

                <div className="settings-rule" />

                <section className="settings-section">
                  <h3>Connect a model</h3>
                  <p className="settings-desc">Pick an endpoint and model without editing fields by hand.</p>
                  <button className="btn btn-sm" onClick={onModels}>Open model setup…</button>
                </section>
              </>
            ) : null}

            {section === "appearance" ? (
              <>
                <section className="settings-section">
                  <h3>Theme</h3>
                  <p className="settings-desc">The Motif palette. Dark and light each carry the same structure.</p>
                  <h4 className="settings-subhead">dark</h4>
                  {themes(darkThemes)}
                  <h4 className="settings-subhead">light</h4>
                  {themes(lightThemes)}
                </section>
              </>
            ) : null}

            {section === "legal" ? <LegalDocument /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
