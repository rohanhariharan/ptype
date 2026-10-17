import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Sidebar from "./components/Sidebar";
import Settings from "./components/Settings";
import Account from "./components/Account";
import ConnectModel from "./components/ConnectModel";
import { useEngine } from "./lib/useEngine";
import { api, getBase, setBase } from "./lib/api";
import type { AuthResp, Section } from "./lib/types";
import Overview from "./panes/Overview";
import TimelinePane from "./panes/TimelinePane";
import Talk from "./panes/Talk";
import Requests from "./panes/Requests";
import Pips from "./panes/Pips";
import Plugins from "./panes/Plugins";
import MCPs from "./panes/MCPs";
import Providers from "./panes/Providers";
import Filesystems from "./panes/Filesystems";
import Agents from "./panes/Agents";
import Background from "./panes/Background";

const ORDER: Section[] = ["overview", "timeline", "talk", "requests", "pips", "plugins", "mcps", "providers", "filesystems", "agents", "background"];

const THEME_KEY = "ptype.theme";
const SIDEBAR_KEY = "ptype.sidebar";

export default function App() {
  const engine = useEngine();
  const [active, setActive] = useState<Section>("overview");
  const [base, setBaseUrl] = useState(getBase());
  const [settings, setSettings] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "ember");
  const [sidebar, setSidebar] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== "0");
  const [auth, setAuth] = useState<AuthResp | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const modelPrompted = useRef(false);

  // First run: ask where the model should run — but only when nothing answers
  // at the default. If Ollama is up, there's nothing to ask about.
  useEffect(() => {
    // wait for the model probe to land before deciding anything
    const unreachable = engine.models !== null && engine.models.models.length === 0;
    if (engine.online && engine.config && engine.config.configured === false && unreachable && !modelPrompted.current) {
      modelPrompted.current = true;
      setModelOpen(true);
    }
  }, [engine.online, engine.config, engine.models]);

  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, sidebar ? "1" : "0");
  }, [sidebar]);

  const refreshAuth = useCallback(() => {
    void api.auth().then(setAuth).catch(() => {});
  }, []);

  useEffect(() => {
    if (engine.online) refreshAuth();
  }, [engine.online, refreshAuth]);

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
    <div className={`shell grain${sidebar ? "" : " side-collapsed"}`}>
      <Sidebar
        active={active}
        onSelect={setActive}
        onSettings={() => setSettings(true)}
        onRefresh={engine.refresh}
        onToggleSidebar={() => setSidebar((v) => !v)}
        onAccount={() => setAccountOpen(true)}
        account={auth?.account ?? null}
        badges={badges}
      />

      <main className="main">
        {active === "overview" && <Overview engine={engine} go={setActive} />}
        {active === "timeline" && <TimelinePane engine={engine} />}
        {active === "requests" && <Requests engine={engine} />}
        {active === "pips" && <Pips engine={engine} />}
        {active === "plugins" && <Plugins engine={engine} />}
        {active === "mcps" && <MCPs engine={engine} />}
        {active === "providers" && <Providers engine={engine} />}
        {active === "filesystems" && <Filesystems engine={engine} />}
        {active === "agents" && <Agents engine={engine} />}
        {active === "background" && <Background engine={engine} />}

        {/* Talk stays mounted so switching sections never wipes the conversation. */}
        <div style={{ display: active === "talk" ? "block" : "none" }}>
          <Talk engine={engine} active={active === "talk"} />
        </div>
      </main>

      {settings ? (
        <Settings
          engine={engine}
          base={base}
          onBase={commitBase}
          theme={theme}
          onTheme={setTheme}
          onModels={() => {
            setSettings(false);
            setModelOpen(true);
          }}
          onClose={() => setSettings(false)}
        />
      ) : null}

      {modelOpen ? (
        <ConnectModel
          config={engine.config}
          models={engine.models}
          onSaved={() => {
            engine.refresh();
            engine.reloadModels();
          }}
          onClose={() => setModelOpen(false)}
        />
      ) : null}

      {accountOpen ? (
        <Account auth={auth} onChanged={refreshAuth} onClose={() => setAccountOpen(false)} />
      ) : null}
    </div>
  );
}
