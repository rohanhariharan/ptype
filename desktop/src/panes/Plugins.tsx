import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import type { CatalogPlugin, Plugin, PluginCategory, PluginsResp } from "../lib/types";

/** Mirrors server/prompts.ts slug() — the job key a pip would reference. */
function slug(s: string): string {
  return (
    (s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 32) || "plugin"
  );
}

function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button className={`switch${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={onClick}>
      <i />
    </button>
  );
}

function Mark({ text, small }: { text: string; small?: boolean }) {
  return <span className={`plug-mark${small ? " sm" : ""}`}>{text}</span>;
}

const CATS: Array<PluginCategory | "all"> = ["all", "build", "quality", "docs", "git", "data", "integration", "product"];

export default function Plugins({ engine }: { engine: EngineState }) {
  const [data, setData] = useState<PluginsResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string>("");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<PluginCategory | "all">("all");

  const load = useCallback(() => {
    void api
      .plugins()
      .then((r) => {
        setData(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    load();
  }, [load, engine.online]);

  const installed = data?.plugins ?? [];
  const catalog = data?.catalog ?? [];
  const installedIds = useMemo(() => new Set(installed.map((p) => p.id)), [installed]);
  const enabledCount = installed.filter((p) => p.enabled).length;

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return catalog.filter((p) => {
      if (cat !== "all" && p.category !== cat) return false;
      if (!needle) return true;
      return `${p.name} ${p.description} ${p.category}`.toLowerCase().includes(needle);
    });
  }, [catalog, q, cat]);

  const present = useMemo(() => new Set(catalog.map((p) => p.category)), [catalog]);

  async function install(entry: CatalogPlugin) {
    setBusy(entry.id);
    setError(null);
    try {
      await api.installPlugin(entry.id);
      load();
      engine.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  async function toggle(plugin: Plugin) {
    setBusy(plugin.id);
    setData((d) => (d ? { ...d, plugins: d.plugins.map((p) => (p.id === plugin.id ? { ...p, enabled: !p.enabled } : p)) } : d));
    try {
      await api.setPluginEnabled(plugin.id, !plugin.enabled);
      engine.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      load();
    } finally {
      setBusy("");
    }
  }

  async function remove(plugin: Plugin) {
    setBusy(plugin.id);
    try {
      await api.removePlugin(plugin.id);
      setData((d) => (d ? { ...d, plugins: d.plugins.filter((p) => p.id !== plugin.id) } : d));
      engine.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="page-inner stack">
      <h1 className="page-title">Plugins</h1>

      {error ? (
        <div className="panel pad faint" style={{ color: "var(--ember)", fontSize: 12.5 }}>
          {error}
        </div>
      ) : null}

      <section className="stack">
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>Installed</h2>
          <span className="faint" style={{ fontSize: 12.5 }}>
            {installed.length}
          </span>
          <span className="spacer" style={{ flex: 1 }} />
          <span className="pill ok">{enabledCount} enabled</span>
        </div>
        {installed.length === 0 ? (
          <div className="panel pad faint" style={{ fontSize: 13.5 }}>
            No plugins yet — install one from the marketplace below. An enabled plugin's role shows up in{" "}
            <span className="mono">Pips → job</span>.
          </div>
        ) : (
          <div className="rows">
            {installed.map((p) => (
              <div className="rowline" key={p.id}>
                <Mark text={p.mark} />
                <div className="grow">
                  <div className="plug-name">
                    {p.name}
                    <span className="plug-ver">v{p.version}</span>
                    <span className="tool-tag" style={{ fontSize: 11 }}>
                      job · {slug(p.name)}
                    </span>
                  </div>
                  <div className="d" style={{ whiteSpace: "normal" }}>
                    {p.description}
                  </div>
                </div>
                <Switch on={p.enabled} label={`Toggle ${p.name}`} onClick={() => void toggle(p)} />
                <button className="btn-icon" title={`Remove ${p.name}`} disabled={busy === p.id} onClick={() => void remove(p)}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="stack">
        <div className="toolbar">
          <h2 style={{ fontSize: 22 }}>Marketplace</h2>
          <span className="faint" style={{ fontSize: 12.5 }}>
            {list.length}
          </span>
          <span className="spacer" style={{ flex: 1 }} />
          <input
            className="input"
            style={{ minWidth: 200 }}
            placeholder="Search plugins"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="search plugins"
          />
        </div>

        <div className="subtabs" style={{ alignSelf: "flex-start" }}>
          {CATS.filter((c) => c === "all" || present.has(c)).map((c) => (
            <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>

        <div className="grid-2">
          {list.map((p) => {
            const isInstalled = installedIds.has(p.id);
            const local = installed.find((i) => i.id === p.id);
            return (
              <div className="panel pad plug-card" key={p.id}>
                <div className="plug-card-top">
                  <Mark text={p.mark} />
                  <div className="grow">
                    <div className="plug-name">{p.name}</div>
                    <div className="plug-meta">
                      {p.category} · v{p.version} · {p.author}
                    </div>
                  </div>
                  {local ? (
                    <Switch on={local.enabled} label={`Toggle ${p.name}`} onClick={() => void toggle(local)} />
                  ) : null}
                </div>
                <p className="desc" style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.55 }}>
                  {p.description}
                </p>
                <div className="toolbar">
                  <span className="faint mono" style={{ fontSize: 11 }}>
                    role · {slug(p.name)}
                  </span>
                  <span className="spacer" style={{ flex: 1 }} />
                  {isInstalled ? (
                    <span className="pill idle">installed</span>
                  ) : (
                    <button className="btn btn-primary btn-sm" disabled={busy === p.id} onClick={() => void install(p)}>
                      {busy === p.id ? "Installing…" : "Install"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {list.length === 0 ? <div className="empty">No plugins match “{q}”.</div> : null}
        </div>
      </section>
    </div>
  );
}
