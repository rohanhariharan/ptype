import { useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import Sidebar from "./components/Sidebar";
import Settings from "./components/Settings";
import { THEMES } from "./components/Settings";
import ConnectModel from "./components/ConnectModel";
import { useEngine } from "./lib/useEngine";
import { getBase, setBase } from "./lib/api";
import type { Section } from "./lib/types";
import Overview from "./panes/Overview";
import Talk from "./panes/Talk";
import Requests from "./panes/Requests";
import Pips from "./panes/Pips";
import Plugins from "./panes/Plugins";
import MCPs from "./panes/MCPs";
import Providers from "./panes/Providers";
import Filesystems from "./panes/Filesystems";
import Background from "./panes/Background";
import VectorDatabases from "./panes/VectorDatabases";
import RAG from "./panes/RAG";
import Mesh from "./panes/tachyon/Mesh";
import Ledger from "./panes/tachyon/Ledger";
import Tasks from "./panes/tachyon/Tasks";
import TachyonTable from "./panes/tachyon/Table";
import TachyonSync from "./panes/tachyon/Sync";

const ORDER: Section[] = ["overview", "talk", "requests", "pips", "plugins", "mcps", "providers", "filesystems", "background", "vector-databases", "rag", "tachyon", "tachyon-ledger", "tachyon-tasks", "tachyon-table", "tachyon-sync"];

const THEME_KEY = "ptype.theme";
const SIDEBAR_KEY = "ptype.sidebar";
const LAYOUT_KEY = "ptype.layout.v2";

export default function App() {
  const engine = useEngine();
  const [active, setActive] = useState<Section>("overview");
  const [base, setBaseUrl] = useState(getBase());
  const [settings, setSettings] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "ember");
  const [sidebar, setSidebar] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== "0");
  const [layout, setLayout] = useState(() => localStorage.getItem(LAYOUT_KEY) || "ledger");
  const [modelOpen, setModelOpen] = useState(false);
  const modelPrompted = useRef(false);
  const [finishedBadge, setFinishedBadge] = useState(0);
  const finishedCursor = useRef<number | null>(null);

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

  useEffect(() => {
    document.documentElement.dataset.layout = layout;
    localStorage.setItem(LAYOUT_KEY, layout);
  }, [layout]);

  useEffect(() => {
    const root = document.documentElement;
    const def = THEMES.find((t) => t.id === theme);
    if (theme && theme !== "ember") root.dataset.theme = theme;
    else delete root.dataset.theme;
    if (def?.mode === "light") root.dataset.mode = "light";
    else delete root.dataset.mode;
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
    } as Partial<Record<Section, number>>;
  }, [engine.snapshot]);

  // Native app badge: +1 for every task that finishes while the console is open.
  useEffect(() => {
    const events = engine.snapshot?.events;
    if (!events || events.length === 0) return;
    const maxId = events.reduce((m, e) => Math.max(m, e.id), 0);
    if (finishedCursor.current === null) {
      finishedCursor.current = maxId;
      return;
    }
    if (maxId <= finishedCursor.current) return;
    const count = events.filter(
      (e) => e.id > finishedCursor.current! && e.kind === "task" && e.title.startsWith("finished "),
    ).length;
    finishedCursor.current = maxId;
    if (count > 0 && active !== "requests") setFinishedBadge((n) => n + count);
  }, [engine.snapshot, active]);

  useEffect(() => {
    try {
      void getCurrentWindow().setBadgeCount(finishedBadge > 0 ? finishedBadge : undefined).catch(() => {});
    } catch {
      /* browser preview — no native window */
    }
  }, [finishedBadge]);

  useEffect(() => {
    if (active === "requests") setFinishedBadge(0);
  }, [active]);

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
        badges={badges}
      />

      <main className="main">
        {active === "overview" && <Overview engine={engine} go={setActive} />}
        {active === "requests" && <Requests engine={engine} />}
        {active === "pips" && <Pips engine={engine} />}
        {active === "plugins" && <Plugins engine={engine} />}
        {active === "mcps" && <MCPs engine={engine} />}
        {active === "providers" && <Providers engine={engine} />}
        {active === "filesystems" && <Filesystems engine={engine} />}
        {active === "background" && <Background engine={engine} />}
        {active === "vector-databases" && <VectorDatabases />}
        {active === "rag" && <RAG />}
        {active === "tachyon" && <Mesh engine={engine} />}
        {active === "tachyon-ledger" && <Ledger engine={engine} />}
        {active === "tachyon-tasks" && <Tasks engine={engine} />}
        {active === "tachyon-table" && <TachyonTable engine={engine} />}
        {active === "tachyon-sync" && <TachyonSync />}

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
          layout={layout}
          onLayout={setLayout}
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

    </div>
  );
}
