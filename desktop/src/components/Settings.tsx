import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import type { Billing, Integrations } from "../lib/types";
import { useModels } from "../lib/useEngine";
import { LegalDocument } from "./Legal";
import { BUILTIN_THEMES, loadCustomThemes, saveCustomThemes, slug, themeById, type Theme } from "../lib/themes";

const KINDS = ["ollama", "openai", "anthropic"];

const LAYOUTS: { id: string; name: string; note: string }[] = [
  { id: "comfortable", name: "Comfortable", note: "cards and soft depth" },
  { id: "ledger", name: "Ledger", note: "rows, hairlines, compact" },
  { id: "broadsheet", name: "Broadsheet", note: "editorial grid and rules" },
];

type Section = "general" | "account" | "model" | "appearance" | "integrations" | "legal";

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
  const [billing, setBilling] = useState<Billing | null>(null);
  const [licenseKey, setLicenseKey] = useState("");
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [licenseNote, setLicenseNote] = useState<string | null>(null);
  const [url, setUrl] = useState(base);
  const [kind, setKind] = useState(provider.kind);
  const [purl, setPurl] = useState(provider.url);
  const [model, setModel] = useState(provider.model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [customThemes, setCustomThemes] = useState<Theme[]>(() => loadCustomThemes());
  const [customName, setCustomName] = useState("");
  const [customMode, setCustomMode] = useState<"dark" | "light">(() => themeById(theme)?.mode ?? "dark");
  const [customColors, setCustomColors] = useState<string[]>(() => [...(themeById(theme)?.colors ?? BUILTIN_THEMES[0].colors)]);
  const [customNote, setCustomNote] = useState<string | null>(null);
  const [integrationBusy, setIntegrationBusy] = useState(false);
  const [integrationNote, setIntegrationNote] = useState<string | null>(null);
  const [obsidianVault, setObsidianVault] = useState("");
  const [obsidianFolder, setObsidianFolder] = useState("Typecode");
  const [obsidianEnabled, setObsidianEnabled] = useState(false);
  const [notionPageId, setNotionPageId] = useState("");
  const [notionEnabled, setNotionEnabled] = useState(false);
  const [notionHasToken, setNotionHasToken] = useState(false);
  const [notionToken, setNotionToken] = useState("");
  const [notionClearToken, setNotionClearToken] = useState(false);

  useEffect(() => setUrl(base), [base]);

  useEffect(() => {
    void api
      .billing()
      .then(setBilling)
      .catch(() => {});
  }, []);

  async function activate() {
    setLicenseBusy(true);
    setLicenseNote(null);
    try {
      const r = await api.setLicense(licenseKey.trim());
      setBilling((b) => (b ? { ...b, license: r.license, capabilities: r.capabilities, limits: r.limits } : b));
      setLicenseKey("");
      setLicenseNote(
        r.license.verified
          ? `Licence active. ${r.license.daysLeft ?? 0} days left.`
          : "Key accepted, but it has expired.",
      );
    } catch (e) {
      setLicenseNote(e instanceof Error ? e.message : String(e));
    } finally {
      setLicenseBusy(false);
    }
  }

  async function removeKey() {
    setLicenseBusy(true);
    setLicenseNote(null);
    try {
      const r = await api.clearLicense();
      setBilling((b) => (b ? { ...b, license: r.license, capabilities: [], limits: r.limits } : b));
      setLicenseNote("Key removed. Typecode is back on Base.");
    } catch (e) {
      setLicenseNote(e instanceof Error ? e.message : String(e));
    } finally {
      setLicenseBusy(false);
    }
  }

  useEffect(() => {
    api
      .integrations()
      .then((cfg: Integrations) => {
        setObsidianVault(cfg.obsidian.vaultPath);
        setObsidianFolder(cfg.obsidian.folder);
        setObsidianEnabled(cfg.obsidian.enabled);
        setNotionPageId(cfg.notion.parentPageId);
        setNotionEnabled(cfg.notion.enabled);
        setNotionHasToken(cfg.notion.hasToken);
      })
      .catch((err) => setIntegrationNote(err instanceof Error ? err.message : String(err)));
  }, []);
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

  async function saveIntegrations() {
    setIntegrationBusy(true);
    setIntegrationNote(null);
    try {
      const next = await api.saveIntegrations({
        obsidian: { vaultPath: obsidianVault, folder: obsidianFolder || "Typecode", enabled: obsidianEnabled },
        notion: {
          parentPageId: notionPageId,
          enabled: notionEnabled,
          token: notionToken.trim() || undefined,
          clearToken: notionClearToken,
        },
      });
      setNotionHasToken(next.notion.hasToken);
      setNotionToken("");
      setNotionClearToken(false);
      setIntegrationNote("Integrations saved.");
    } catch (e) {
      setIntegrationNote(e instanceof Error ? e.message : String(e));
    } finally {
      setIntegrationBusy(false);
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

  function themes(list: Theme[]) {
    return (
      <div className="settings-themes">
        {list.map((t) => (
          <div key={t.id} className="theme-cell">
            <button
              className={`theme-swatch ${theme === t.id ? "on" : ""}`}
              onClick={() => onTheme(t.id)}
              aria-label={`${t.name}, ${t.mode} theme`}
            >
              <span className="theme-pixels">
                {t.colors.slice(0, 5).map((c, i) => (
                  <i key={i} style={{ background: c }} />
                ))}
              </span>
              <span className="theme-mode">{t.mode === "dark" ? "ink" : "paper"}</span>
            </button>
            <span className="theme-name">{t.name}</span>
          </div>
        ))}
      </div>
    );
  }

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
            <button className={section === "account" ? "on" : ""} onClick={() => setSection("account")}>
              Account
            </button>
            <button className={section === "model" ? "on" : ""} onClick={() => setSection("model")}>
              Model
            </button>
            <button className={section === "appearance" ? "on" : ""} onClick={() => setSection("appearance")}>
              Appearance
            </button>
            <button className={section === "integrations" ? "on" : ""} onClick={() => setSection("integrations")}>
              Integrations
            </button>
            <button className={section === "legal" ? "on" : ""} onClick={() => setSection("legal")}>
              Legal
            </button>
            <div className="settings-version">
              Typecode {__APP_VERSION__}
              <span>local-first</span>
            </div>
          </nav>

          <div className="settings-pane">
            {section === "general" ? (
              <>
                <section className="settings-section">
                  <h3>Engine</h3>
                  <p className="settings-desc">The local ptype engine Typecode talks to.</p>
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

            {section === "account" ? (
              <>
                <section className="settings-section">
                  <h3>Plan</h3>
                  <p className="settings-desc">
                    A licence is a signed key. It verifies on this machine, works offline, and never phones home.
                  </p>
                  <div className="settings-status">
                    <span className={`pill ${billing?.license.verified ? "ok" : billing?.license.present ? "err" : ""}`}>
                      {billing?.license.verified ? billing.license.plan : billing?.license.present ? "expired" : "free"}
                    </span>
                    <span className="settings-note">
                      {billing?.license.verified
                        ? `${billing.license.daysLeft ?? 0} days left · ${billing.limits?.pips ?? 5} Pips`
                        : billing?.license.present
                          ? "the key on file has expired"
                          : "free forever · 5 Pips"}
                    </span>
                  </div>
                  {billing?.license.verified && (billing.license.sub || billing.license.org || billing.license.seats) ? (
                    <p className="settings-note">
                      {[billing.license.sub, billing.license.org, billing.license.seats ? `${billing.license.seats} seats` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                </section>

                <div className="settings-rule" />

                <section className="settings-section">
                  <h3>Licence key</h3>
                  <p className="settings-desc">Paste the key from your receipt. Keys are issued by hand until checkout is live, and there is no account to create.</p>
                  <div className="settings-inline">
                    <input
                      className="input mono"
                      placeholder="PT1-…"
                      value={licenseKey}
                      spellCheck={false}
                      onChange={(e) => setLicenseKey(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && licenseKey.trim() && void activate()}
                    />
                    <button className="btn btn-sm" disabled={licenseBusy || !licenseKey.trim()} onClick={() => void activate()}>
                      Activate
                    </button>
                  </div>
                  <div className="settings-inline" style={{ marginTop: 8 }}>
                    {billing?.license.present ? (
                      <button className="btn btn-sm" disabled={licenseBusy} onClick={() => void removeKey()}>
                        Remove key
                      </button>
                    ) : null}
                    <a className="settings-note" href="https://ptype.app/pricing" target="_blank" rel="noreferrer">
                      Compare plans
                    </a>
                  </div>
                  {licenseNote ? <p className="settings-note">{licenseNote}</p> : null}
                </section>

                <div className="settings-rule" />

                <section className="settings-section">
                  <h3>What each plan includes</h3>
                  <p className="settings-desc">Only the Pips count is enforced today; everything marked soon is still in development.</p>
                  <div className="settings-plans">
                    <div className="settings-plan">
                      <b>Free</b>
                      <span>5 Pips · one machine · your own model</span>
                    </div>
                    <div className="settings-plan">
                      <b>Spark</b>
                      <span>20 Pips · priority runs · hosted models (soon)</span>
                    </div>
                    <div className="settings-plan">
                      <b>Pro</b>
                      <span>100 Pips · sync and backup (soon) · Duplex (soon)</span>
                    </div>
                    <div className="settings-plan">
                      <b>Team</b>
                      <span>sharing, seats, shared memory and a cost ledger (soon)</span>
                    </div>
                  </div>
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
                  <p className="settings-desc">The Typecode palette. Dark and light each carry the same structure.</p>
                  <h4 className="settings-subhead">dark</h4>
                  {themes(darkThemes)}
                  <h4 className="settings-subhead">light</h4>
                  {themes(lightThemes)}
                </section>

                <div className="settings-rule" />

                <section className="settings-section">
                  <h3>Mascot</h3>
                  <p className="settings-desc">
                    Pip sits on the prompt bar, reacts while it works, and plays on the bar when nothing is happening.
                  </p>
                  <div className="settings-layouts">
                    <button className={`settings-layout${showPip ? " on" : ""}`} onClick={() => onShowPip(true)}>
                      <strong>On</strong>
                      <span>show Pip on the prompt bar</span>
                    </button>
                    <button className={`settings-layout${!showPip ? " on" : ""}`} onClick={() => onShowPip(false)}>
                      <strong>Off</strong>
                      <span>a quiet prompt bar</span>
                    </button>
                  </div>
                </section>

                <div className="settings-rule" />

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

            {section === "integrations" ? (
              <>
                <section className="settings-section">
                  <h3>Integrations</h3>
                  <p className="settings-desc">
                    Export finished research reports from the diff view into your notes. Nothing is
                    sent until you choose Obsidian or Notion on a report.
                  </p>
                  <div className="settings-status">
                    <span className={`pill ${obsidianEnabled ? "ok" : ""}`}>{obsidianEnabled ? "on" : "off"}</span>
                    <span className="settings-note">Obsidian · local vault</span>
                    <span className={`pill ${notionEnabled && notionHasToken ? "ok" : ""}`}>
                      {notionEnabled && notionHasToken ? "on" : "off"}
                    </span>
                    <span className="settings-note">Notion · API</span>
                  </div>

                  <h4 className="settings-subhead">Obsidian</h4>
                  <div className="settings-grid">
                    <label className="settings-field span-2">
                      <span>Vault path</span>
                      <input
                        className="input mono"
                        value={obsidianVault}
                        onChange={(e) => setObsidianVault(e.target.value)}
                        placeholder="~/Documents/MyVault"
                      />
                    </label>
                    <label className="settings-field">
                      <span>Folder inside vault</span>
                      <input
                        className="input mono"
                        value={obsidianFolder}
                        onChange={(e) => setObsidianFolder(e.target.value)}
                        placeholder="Typecode"
                      />
                    </label>
                    <label className="settings-check">
                      <input
                        type="checkbox"
                        checked={obsidianEnabled}
                        onChange={(e) => setObsidianEnabled(e.target.checked)}
                      />
                      Enable Obsidian export
                    </label>
                  </div>
                  <p className="settings-desc" style={{ marginTop: 10 }}>
                    Reports are copied as .md files into the folder. The original report stays in
                    ~/ptype/research.
                  </p>
                </section>

                <div className="settings-rule" />

                <section className="settings-section">
                  <h4 className="settings-subhead" style={{ marginTop: 0 }}>Notion</h4>
                  <p className="settings-desc">
                    Create an internal integration, share the parent page with it, then paste the
                    token here. Typecode creates a child page with the report content.
                  </p>
                  <div className="settings-grid">
                    <label className="settings-field span-2">
                      <span>Parent page ID or URL</span>
                      <input
                        className="input mono"
                        value={notionPageId}
                        onChange={(e) => setNotionPageId(e.target.value)}
                        placeholder="https://www.notion.so/… or 32-character page id"
                      />
                    </label>
                    <label className="settings-field span-2">
                      <span>Integration token</span>
                      <input
                        className="input"
                        type="password"
                        value={notionToken}
                        onChange={(e) => {
                          setNotionToken(e.target.value);
                          if (e.target.value) setNotionClearToken(false);
                        }}
                        placeholder={notionHasToken ? "saved — leave blank to keep" : "secret_…"}
                      />
                    </label>
                    <label className="settings-check">
                      <input
                        type="checkbox"
                        checked={notionEnabled}
                        onChange={(e) => setNotionEnabled(e.target.checked)}
                      />
                      Enable Notion export
                    </label>
                    {notionHasToken ? (
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setNotionClearToken(true);
                          setNotionToken("");
                          setNotionHasToken(false);
                          setIntegrationNote("Token will be removed when you save.");
                        }}
                      >
                        Remove token
                      </button>
                    ) : null}
                  </div>
                  <p className="settings-desc" style={{ marginTop: 10 }}>
                    The token is stored in the local ptype ledger and never shown again. The parent
                    page must be shared with the integration.
                  </p>
                </section>

                <div className="settings-actions">
                  <button className="btn btn-primary btn-sm" disabled={integrationBusy} onClick={() => void saveIntegrations()}>
                    {integrationBusy ? "saving…" : "Save integrations"}
                  </button>
                  {integrationNote ? <span className="settings-note">{integrationNote}</span> : null}
                </div>
              </>
            ) : null}

            {section === "legal" ? <LegalDocument /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
