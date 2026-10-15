import { useEffect, useMemo, useState } from "react";
import Sidebar from "./components/Sidebar";
import Settings from "./components/Settings";
import { useEngine } from "./lib/useEngine";
import { getBase, setBase } from "./lib/api";
import type { Section } from "./lib/types";
import Overview from "./panes/Overview";
import TimelinePane from "./panes/TimelinePane";
import Talk from "./panes/Talk";
import Requests from "./panes/Requests";
import MCPs from "./panes/MCPs";
import Providers from "./panes/Providers";
import Filesystems from "./panes/Filesystems";
import Agents from "./panes/Agents";

const ORDER: Section[] = ["overview", "timeline", "talk", "requests", "mcps", "providers", "filesystems", "agents"];
const TITLES: Record<Section, string> = {
  overview: "Overview",
  timeline: "Timeline",
  talk: "Talk",
  requests: "Requests",
  mcps: "MCPs",
  providers: "Providers",
  filesystems: "Filesystems",
  agents: "Agents",
};

const THEME_KEY = "ptype.theme";

export default function App() {
  const engine = useEngine();
  const [active, setActive] = useState<Section>("overview");
  const [base, setBaseUrl] = useState(getBase());
  const [settings, setSettings] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "ember");

  useEffect(() => {
    const root = document.documentElement;
    if (theme && theme !== "ember") root.dataset.theme = theme;
    else delete root.dataset.theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
      const n = Number(e.key);
      if (n >= 1 && n <= ORDER.length) setActive(ORDER[n - 1]);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const badges = useMemo(() => {
    const snap = engine.snapshot;
    const pending = snap?.projects.flatMap((p) => p.todos).filter((t) => t.state !== "done").length ?? 0;
    return {
      requests: pending,
      timeline: snap?.events.length ?? 0,
      agents: snap?.threads.length ?? 0,
    } as Partial<Record<Section, number>>;
  }, [engine.snapshot]);

  function commitBase(url: string) {
    setBase(url);
    setBaseUrl(url);
    engine.refresh();
  }

  return (
    <div className="shell grain">
      <Sidebar active={active} onSelect={setActive} onSettings={() => setSettings(true)} badges={badges} />

      <main className="main">
        <div className="topbar">
          <span className="crumb">
            workspace <b>/ {TITLES[active]}</b>
          </span>
          <span className="spacer" />
          <button className="btn-icon" onClick={() => setSettings(true)} title="Settings" aria-label="Settings">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.88 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
            </svg>
          </button>
          <button className="btn btn-sm" onClick={engine.refresh}>Refresh</button>
        </div>

        {active === "overview" && <Overview engine={engine} go={setActive} />}
        {active === "timeline" && <TimelinePane engine={engine} />}
        {active === "requests" && <Requests engine={engine} />}
        {active === "mcps" && <MCPs engine={engine} />}
        {active === "providers" && <Providers engine={engine} />}
        {active === "filesystems" && <Filesystems engine={engine} />}
        {active === "agents" && <Agents engine={engine} />}

        {/* Talk stays mounted so switching sections never wipes the conversation. */}
        <div style={{ display: active === "talk" ? "block" : "none" }}>
          <Talk engine={engine} />
        </div>
      </main>

      {settings ? (
        <Settings
          engine={engine}
          base={base}
          onBase={commitBase}
          theme={theme}
          onTheme={setTheme}
          onClose={() => setSettings(false)}
        />
      ) : null}
    </div>
  );
}
