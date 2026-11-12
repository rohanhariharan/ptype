import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { useModels } from "../lib/useEngine";
import { isTauri } from "../lib/workbench";
import { LegalDocument } from "./Legal";
import { BUILTIN_THEMES, loadCustomThemes, saveCustomThemes, slug, themeById, type Theme } from "../lib/themes";

const KINDS = ["ollama", "openai", "anthropic"];

const LAYOUTS: { id: string; name: string; note: string }[] = [
  { id: "comfortable", name: "Comfortable", note: "cards and soft depth" },
  { id: "ledger", name: "Ledger", note: "rows, hairlines, compact" },
  { id: "broadsheet", name: "Broadsheet", note: "editorial grid and rules" },
];

type Section = "general" | "model" | "appearance" | "legal";

const TITLES: Record<Section, string> = {
  general: "General",
  model: "Model",
  appearance: "Appearance",
  legal: "Legal",
};

export default function Settings({
  engine,
  base,
  onBase,
  theme,
  onTheme,
  layout,
  onLayout,
  showPip,
  onShowPip,
  systemPrompt,
  onSystemPrompt,
  initialSection = "general",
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
  showPip: boolean;
  onShowPip: (on: boolean) => void;
  systemPrompt: string;
  onSystemPrompt: (text: string) => void;
  initialSection?: Section;
  onModels: () => void;
  onClose: () => void;
}) {
  const { models, reload } = useModels();
  const provider = models?.provider ?? {
    kind: engine.config?.kind ?? "ollama",
    url: engine.config?.url ?? "",
    model: engine.config?.model ?? "",
  };

  const [section, setSection] = useState<Section>(initialSection);
  const [url, setUrl] = useState(base);
  const [kind, setKind] = useState(provider.kind);
  const [purl, setPurl] = useState(provider.url);
  const [model, setModel] = useState(provider.model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [permRules, setPermRules] = useState<{ tool: string; project: string }[]>([]);
  const [nerd, setNerdState] = useState(() => localStorage.getItem("typecode.nerd") === "1");
  const [updateState, setUpdateState] = useState<"idle" | "checking" | "latest" | "ready" | "error">("idle");
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const updaterRef = useRef<{ downloadAndInstall: () => Promise<void> } | null>(null);
  const inTauri = isTauri();
  const [customThemes, setCustomThemes] = useState<Theme[]>(() => loadCustomThemes());
  const [customName, setCustomName] = useState("");
  const [customMode, setCustomMode] = useState<"dark" | "light">(() => themeById(theme)?.mode ?? "dark");
  const [customColors, setCustomColors] = useState<string[]>(() => [...(themeById(theme)?.colors ?? BUILTIN_THEMES[0].colors)]);
  const [customNote, setCustomNote] = useState<string | null>(null);

  useEffect(() => setUrl(base), [base]);

  useEffect(() => {
    void checkUpdates(false);
    // A launch check stays quiet unless there is something to install.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void api
      .permissions()
      .then((r) => setPermRules(r.rules))
      .catch(() => {});
  }, []);

  /** Ask the update endpoint once. Quietly on launch, loudly from the button. */
  async function checkUpdates(loud = true) {
    if (!inTauri) {
      if (loud) setUpdateNote("Updates are checked inside the desktop app.");
      return;
    }
    if (loud) setUpdateState("checking");
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const found = await check();
      if (!found) {
        if (loud) {
          setUpdateState("latest");
          setUpdateNote("No newer build yet.");
        }
        return;
      }
      updaterRef.current = found;
      setUpdateVersion(found.version);
      setUpdateState("ready");
      setUpdateNote(`Version ${found.version} is available.`);
    } catch (err) {
      if (loud) {
        setUpdateState("error");
        setUpdateNote(err instanceof Error ? err.message : "Could not reach the update service.");
      }
    }
  }

  async function installUpdate() {
    const updater = updaterRef.current;
    if (!updater) return;
    setUpdateState("checking");
    setUpdateNote("Downloading the update…");
    try {
      await updater.downloadAndInstall();
      setUpdateState("ready");
      setUpdateNote("Installed. Quit and open Typecode again to finish.");
    } catch (err) {
      setUpdateState("error");
      setUpdateNote(err instanceof Error ? err.message : "The update did not install.");
    }
  }

  function setNerd(on: boolean) {
    setNerdState(on);
    localStorage.setItem("typecode.nerd", on ? "1" : "0");
    window.dispatchEvent(new Event("typecode:nerd"));
  }

  async function clearPermissions() {
    try {
      await api.clearPermissions();
      setPermRules([]);
    } catch {
      /* the list stays as it was */
    }
  }

  async function applyProvider() {
    setBusy(true);
    setNote(null);
    try {
      await api.setProvider({ kind, url: purl, model, apiKey: apiKey || undefined });
      setApiKey("");
      reload();
      engine.refresh();
      // The context dial and the model chip read engine.models, so refresh that
      // cache too — otherwise they keep the previous model's window.
      engine.reloadModels();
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
  const darkThemes = [...BUILTIN_THEMES.filter((t) => t.mode === "dark"), ...customThemes.filter((t) => t.mode === "dark")];
  const lightThemes = [...BUILTIN_THEMES.filter((t) => t.mode === "light"), ...customThemes.filter((t) => t.mode === "light")];

  function saveCustomTheme() {
    const name = customName.trim();
    if (!name) return;
    const id = `custom-${slug(name)}-${Date.now().toString(36)}`;
    const t: Theme = {
      id,
      name,
      mode: customMode,
      colors: customColors.slice(0, 5),
      ember: customColors[0],
      custom: true,
    };
    const next = [...loadCustomThemes(), t];
    saveCustomThemes(next);
    setCustomThemes(next);
    onTheme(id);
    setCustomName("");
    setCustomNote(`“${name}” saved.`);
  }

  function deleteCustomTheme(id: string) {
    const next = loadCustomThemes().filter((t) => t.id !== id);
    saveCustomThemes(next);
    setCustomThemes(next);
    if (theme === id) onTheme("ember");
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel settings-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2>{TITLES[section]}</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close settings">
            ✕
          </button>
        </div>

        <div className="settings-body">
          <nav className="settings-nav" aria-label="Settings sections">
            {(["general", "model", "appearance", "legal"] as Section[]).map((id) => (
              <button
                key={id}
                className={section === id ? "on" : ""}
                aria-current={section === id ? "page" : undefined}
                onClick={() => setSection(id)}
              >
                {TITLES[id]}
              </button>
            ))}
            <div className="settings-version">Typecode {__APP_VERSION__}</div>
          </nav>

          <div className="settings-pane">
            <div className="settings-pane-inner">
            {section === "general" ? (
              <>
                <section className="settings-section">
                  <h3>Engine</h3>
                  <div className="settings-row">
                    <div>
                      <h4>{engine.online ? "Running" : "Not running"}</h4>
                      <p>{engine.online ? "The ptype engine on this machine." : "Nothing answered on the engine address."}</p>
                    </div>
                  </div>
                  <details className="settings-details">
                    <summary>Connection</summary>
                    <div className="settings-inline" style={{ marginTop: 10 }}>
                      <input
                        id="settings-base"
                        className="input mono"
                        value={url}
                        aria-label="Engine base URL"
                        onChange={(e) => setUrl(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && onBase(url)}
                      />
                      <button className="btn btn-sm" onClick={() => onBase(url)}>Save</button>
                    </div>
                  </details>
                </section>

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

                <section className="settings-section">
                  <h3>System prompt</h3>
                  <p className="settings-desc">
                    Sent with every chat, after the built-in rules. Ask for a voice, a format, or a standing
                    constraint; leave it empty to use the defaults.
                  </p>
                  <textarea
                    className="input settings-prompt"
                    rows={5}
                    value={systemPrompt}
                    onChange={(e) => onSystemPrompt(e.target.value)}
                    placeholder="e.g. Answer in short paragraphs. Prefer British spelling."
                    spellCheck={false}
                    aria-label="System prompt"
                  />
                  <p className="settings-note">
                    The rule against guessing and falsifying information is always on, whatever you write here.
                  </p>
                </section>

                <section className="settings-section">
                  <h3>Tool permissions</h3>
                  <p className="settings-desc">
                    Pip asks before it runs a command, writes a file, or reaches outside this machine. What you
                    saved with “Always allow” is listed here.
                  </p>
                  {permRules.length ? (
                    <>
                      <ul className="settings-perms">
                        {permRules.map((rule) => (
                          <li key={`${rule.tool}:${rule.project}`}>
                            <span className="settings-perm-tool">{rule.tool}</span>
                            <span className="settings-note">{rule.project || "every project"}</span>
                          </li>
                        ))}
                      </ul>
                      <button className="btn btn-sm" onClick={() => void clearPermissions()}>
                        Clear saved permissions
                      </button>
                    </>
                  ) : (
                    <p className="settings-note">Nothing saved. Pip asks each time.</p>
                  )}
                </section>

                <section className="settings-section">
                  <h3>Nerd mode</h3>
                  <div className="settings-row">
                    <div>
                      <h4>Show the numbers</h4>
                      <p>Tokens, speed, cost and the context percentage under each answer.</p>
                    </div>
                    <div className="settings-seg" role="group" aria-label="Nerd mode">
                      <button className={nerd ? "on" : ""} onClick={() => setNerd(true)}>
                        On
                      </button>
                      <button className={!nerd ? "on" : ""} onClick={() => setNerd(false)}>
                        Off
                      </button>
                    </div>
                  </div>
                </section>

                <section className="settings-section">
                  <h3>Updates</h3>
                  <div className="settings-row">
                    <div>
                      <h4>Typecode {__APP_VERSION__}</h4>
                      <p>{updateNote ?? "Fixes and features arrive as a signed update, checked when the app opens."}</p>
                    </div>
                    {updateState === "ready" && updateVersion ? (
                      <button className="btn btn-primary btn-sm" onClick={() => void installUpdate()}>
                        Install {updateVersion}
                      </button>
                    ) : (
                      <button
                        className="btn btn-sm"
                        disabled={updateState === "checking" || !inTauri}
                        onClick={() => void checkUpdates(true)}
                      >
                        {updateState === "checking" ? "Checking…" : "Check for updates"}
                      </button>
                    )}
                  </div>
                </section>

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
                    <span>{modelOnline ? "reachable" : "unreachable"}</span>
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
                  <p className="settings-desc">The Typecode palette. Dark and light each carry the same structure.</p>
                  <select
                    className="input select"
                    value={theme}
                    onChange={(e) => onTheme(e.target.value)}
                    aria-label="Theme"
                  >
                    <optgroup label="Dark">
                      {darkThemes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Light">
                      {lightThemes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </section>

                <section className="settings-section">
                  <h3>Mascot</h3>
                  <div className="settings-row">
                    <div>
                      <h4>Pip on the prompt bar</h4>
                      <p>Reacts while it works and plays when nothing is happening.</p>
                    </div>
                    <div className="settings-seg" role="group" aria-label="Mascot">
                      <button className={showPip ? "on" : ""} onClick={() => onShowPip(true)}>
                        On
                      </button>
                      <button className={!showPip ? "on" : ""} onClick={() => onShowPip(false)}>
                        Off
                      </button>
                    </div>
                  </div>
                </section>

                <section className="settings-section">
                  <h3>Custom themes</h3>
                  <p className="settings-desc">
                    Five accent colours, saved on this machine. Pick a dark or paper surface and name it.
                  </p>
                  <div className="custom-theme">
                    <div className="custom-row">
                      <input
                        className="input"
                        placeholder="Theme name"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        aria-label="Theme name"
                      />
                      <div className="custom-mode" role="group" aria-label="Theme mode">
                        <button className={customMode === "dark" ? "on" : ""} onClick={() => setCustomMode("dark")}>
                          Dark
                        </button>
                        <button className={customMode === "light" ? "on" : ""} onClick={() => setCustomMode("light")}>
                          Light
                        </button>
                      </div>
                    </div>
                    <div className="custom-colors">
                      {customColors.map((c, i) => (
                        <label key={i}>
                          <input
                            type="color"
                            value={c}
                            onChange={(e) =>
                              setCustomColors((cur) => cur.map((x, n) => (n === i ? e.target.value : x)))
                            }
                            aria-label={`Accent ${i + 1}`}
                          />
                          <span>{i + 1}</span>
                        </label>
                      ))}
                    </div>
                    <div className="custom-preview" aria-hidden="true">
                      <span style={{ background: `linear-gradient(90deg, ${customColors.join(", ")})` }} />
                    </div>
                    <div className="settings-inline">
                      <button className="btn btn-primary btn-sm" onClick={saveCustomTheme} disabled={!customName.trim()}>
                        Save theme
                      </button>
                      {customNote ? <span className="settings-note">{customNote}</span> : null}
                    </div>
                  </div>

                  {customThemes.length ? (
                    <div className="custom-list">
                      {customThemes.map((t) => (
                        <div className="custom-item" key={t.id}>
                          <span className="custom-dot" style={{ background: `linear-gradient(90deg, ${t.colors.join(", ")})` }} />
                          <span>{t.name}</span>
                          <span className="custom-mode-note">{t.mode}</span>
                          <button className="btn-icon" onClick={() => deleteCustomTheme(t.id)} aria-label={`Delete ${t.name}`}>
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </section>
              </>
            ) : null}

            {section === "legal" ? <LegalDocument /> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
