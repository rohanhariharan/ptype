import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import Settings from "./components/Settings";
import { THEMES } from "./components/Settings";
import ConnectModel from "./components/ConnectModel";
import CommandPalette, { type Command } from "./components/CommandPalette";
import QuickRequest from "./components/QuickRequest";
import RunControl from "./components/RunControl";
import RagIndexToast from "./components/RagIndexToast";
import Start from "./components/Start";
import Onboarding from "./components/Onboarding";
import TabBar from "./components/TabBar";
import { useEngine } from "./lib/useEngine";
import { useControl } from "./lib/useControl";
import { getBase, setBase } from "./lib/api";
import { NAV_COMMANDS } from "./lib/navigation";
import { TAB_TYPES, type AppTab } from "./lib/tabCatalog";
import type { Section } from "./lib/types";
import Overview from "./panes/Overview";
import Talk from "./panes/Talk";
import Requests from "./panes/Requests";
import Pips from "./panes/Pips";
import Plugins from "./panes/Plugins";
import MCPs from "./panes/MCPs";
import Background from "./panes/Background";
import Search from "./panes/Search";
import Mesh from "./panes/tachyon/Mesh";

const THEME_KEY = "ptype.theme";
const LAYOUT_KEY = "ptype.layout.v2";

export default function App() {
  const engine = useEngine();
  const controlState = useControl(engine.online);
  const pauseAll = controlState.pause;
  const resumeAll = controlState.resume;
  const paused = controlState.control?.paused ?? false;

  // The app is a small tabbed workspace. There is no permanent dashboard or
  // sidebar: the start surface is just a name and a shortcut.
  const [tabs, setTabs] = useState<AppTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [newTabOpen, setNewTabOpen] = useState(false);
  const [userName, setUserName] = useState(() => {
    try {
      return localStorage.getItem("motif.name") ?? "";
    } catch {
      return "";
    }
  });
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    try {
      return !localStorage.getItem("motif.name") && localStorage.getItem("motif.onboarded") !== "1";
    } catch {
      return true;
    }
  });
  const tabSeq = useRef(0);
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0] ?? null;
  const activeTabKey = activeTab?.id ?? null;
  const activeSection = activeTab?.section;

  const [base, setBaseUrl] = useState(getBase());
  const [settings, setSettings] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [controlOpen, setControlOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "ember");
  const [layout, setLayout] = useState(() => localStorage.getItem(LAYOUT_KEY) || "ledger");
  const [modelOpen, setModelOpen] = useState(false);
  const modelPrompted = useRef(false);
  const [finishedBadge, setFinishedBadge] = useState(0);
  const finishedCursor = useRef<number | null>(null);

  // First run: ask where the model should run — but only when nothing answers
  // at the default. If Ollama is up, there's nothing to ask about.
  useEffect(() => {
    const unreachable = engine.models !== null && engine.models.models.length === 0;
    if (engine.online && engine.config && engine.config.configured === false && unreachable && !modelPrompted.current) {
      modelPrompted.current = true;
      setModelOpen(true);
    }
  }, [engine.online, engine.config, engine.models]);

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

  // Number keys switch between the tabs that are currently open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector(".cmd-backdrop, .modal-backdrop")) return;
      const el = e.target as HTMLElement;
      if (
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          el.isContentEditable)
      ) {
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= tabs.length) setActiveTabId(tabs[n - 1].id);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tabs]);

  // ⌘N opens the tab chooser. Quick capture moves to ⇧⌘N so it no longer
  // fights the browser-like new-tab shortcut.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        setNewTabOpen(false);
        setQuickOpen(false);
        setSettings(false);
        setCommandOpen((v) => !v);
        return;
      }
      if (key === "n" && e.shiftKey) {
        e.preventDefault();
        setNewTabOpen(false);
        setCommandOpen(false);
        setSettings(false);
        setQuickOpen(true);
        return;
      }
      if (key === "n") {
        e.preventDefault();
        setCommandOpen(false);
        setSettings(false);
        setQuickOpen(false);
        setNewTabOpen((v) => !v);
        return;
      }
      if (key === "w") {
        e.preventDefault();
        if (activeTabKey) closeTab(activeTabKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // closeTab reads the current tab list; re-bind when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTabKey, tabs]);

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
    if (count > 0 && activeSection !== "requests") setFinishedBadge((n) => n + count);
  }, [engine.snapshot, activeSection]);

  useEffect(() => {
    try {
      void getCurrentWindow().setBadgeCount(finishedBadge > 0 ? finishedBadge : undefined).catch(() => {});
    } catch {
      /* browser preview — no native window */
    }
  }, [finishedBadge]);

  useEffect(() => {
    if (activeSection === "requests") setFinishedBadge(0);
  }, [activeSection]);

  function nextTabId(): string {
    tabSeq.current += 1;
    return `tab_${Date.now().toString(36)}_${tabSeq.current.toString(36)}`;
  }

  /** Open a surface. Internal navigation reuses an existing tab of that type;
   *  the new-tab menu passes `newTab: true` so you can deliberately have two. */
  function openTab(
    section: Section,
    opts: { focusProject?: string | null; draft?: string; autoSend?: boolean; newTab?: boolean } = {},
  ) {
    if (!TAB_TYPES.some((tab) => tab.section === section)) return;
    if (!opts.newTab) {
      const existing = tabs.find((tab) => tab.section === section);
      if (existing) {
        const patch: Partial<AppTab> = {};
        if (opts.focusProject !== undefined) patch.focusProject = opts.focusProject;
        if (opts.draft !== undefined) patch.draft = opts.draft;
        if (opts.autoSend !== undefined) patch.autoSend = opts.autoSend;
        if (Object.keys(patch).length) {
          setTabs((cur) => cur.map((tab) => (tab.id === existing.id ? { ...tab, ...patch } : tab)));
        }
        setActiveTabId(existing.id);
        setNewTabOpen(false);
        return;
      }
    }
    const id = nextTabId();
    const tab: AppTab = {
      id,
      section,
      focusProject: opts.focusProject ?? null,
      draft: opts.draft,
      autoSend: opts.autoSend,
    };
    setTabs((cur) => [...cur, tab]);
    setActiveTabId(id);
    setNewTabOpen(false);
  }

  function openNewTab(section: Section) {
    openTab(section, { newTab: true });
  }

  function patchTab(id: string, patch: Partial<AppTab>) {
    setTabs((cur) => cur.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab)));
  }

  function closeTab(id: string) {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    const next = tabs.filter((tab) => tab.id !== id);
    setTabs(next);
    if (activeTabKey === id) {
      const neighbor = next[Math.min(index, next.length - 1)];
      setActiveTabId(neighbor?.id ?? null);
    }
  }

  function go(section: Section) {
    openTab(section, { focusProject: section === "requests" ? null : undefined });
  }

  function openProject(id: string) {
    openTab("requests", { focusProject: id });
  }

  function askPip(prompt: string) {
    setQuickOpen(false);
    const talk =
      tabs.find((tab) => tab.id === activeTabKey && tab.section === "talk") ??
      tabs.find((tab) => tab.section === "talk");
    if (talk) {
      patchTab(talk.id, { draft: prompt });
      setActiveTabId(talk.id);
      setNewTabOpen(false);
      return;
    }
    openTab("talk", { draft: prompt });
  }

  function commitBase(url: string) {
    setBase(url);
    setBaseUrl(url);
    engine.refresh();
  }

  const commands: Command[] = [
    {
      id: "new-tab",
      label: "New tab",
      group: "Do",
      keywords: "open create tab start",
      hint: "⌘N",
      run: () => setNewTabOpen(true),
    },
    ...NAV_COMMANDS.map((nav) => ({
      id: `go-${nav.id}`,
      label: `Open ${nav.label}`,
      group: nav.group,
      keywords: nav.keywords,
      hint: activeSection === nav.id ? "open" : undefined,
      run: () => openTab(nav.id),
    })),
    {
      id: "new-request",
      label: "New request",
      group: "Do",
      keywords: "create file add task inbox capture",
      hint: "⇧⌘N",
      run: () => setQuickOpen(true),
    },
    {
      id: "refresh",
      label: "Refresh engine",
      group: "Do",
      keywords: "reload sync timeline",
      run: engine.refresh,
    },
    {
      id: "settings",
      label: "Settings",
      group: "Do",
      keywords: "preferences model theme connection",
      run: () => setSettings(true),
    },
    {
      id: "control",
      label: "Control center",
      group: "Control",
      keywords: "runs stop pause kill switch active jobs",
      hint: paused ? "paused" : undefined,
      run: () => setControlOpen(true),
    },
    {
      id: "pause",
      label: paused ? "Resume all work" : "Pause all work",
      group: "Control",
      keywords: "stop kill switch freeze block agents jobs",
      run: () => {
        void (paused ? resumeAll() : pauseAll());
      },
    },
  ];

  function pane(tab: AppTab) {
    switch (tab.section) {
      case "overview":
        return (
          <Overview
            engine={engine}
            go={go}
            onOpenProject={openProject}
            paused={paused}
          />
        );
      case "requests":
        return (
          <Requests
            engine={engine}
            focusProject={tab.focusProject}
            onClearFocus={() => patchTab(tab.id, { focusProject: null })}
            paused={paused}
            onAskPip={askPip}
          />
        );
      case "talk":
        return (
          <Talk
            engine={engine}
            onOpenSection={go}
            onOpenProject={openProject}
            onOpenControl={() => setControlOpen(true)}
            onChooseModel={() => setModelOpen(true)}
            draft={tab.draft}
            autoSend={tab.autoSend}
            onDraftUsed={() => patchTab(tab.id, { draft: undefined, autoSend: false })}
          />
        );
      case "pips":
        return <Pips engine={engine} />;
      case "plugins":
        return <Plugins engine={engine} />;
      case "mcps":
        return <MCPs engine={engine} />;
      case "background":
        return <Background engine={engine} />;
      case "rag":
        return <Search />;
      case "tachyon":
        return <Mesh engine={engine} />;
      default:
        return null;
    }
  }

  return (
    <div className="app">
      <TabBar
        tabs={tabs}
        activeId={activeTabKey}
        menuOpen={newTabOpen}
        onToggleMenu={() => setNewTabOpen((v) => !v)}
        onCloseMenu={() => setNewTabOpen(false)}
        onSelect={setActiveTabId}
        onClose={closeTab}
        onNewTab={openNewTab}
        onCommand={() => {
          setNewTabOpen(false);
          setCommandOpen(true);
        }}
        onControl={() => {
          setNewTabOpen(false);
          setControlOpen(true);
        }}
        onSettings={() => {
          setNewTabOpen(false);
          setSettings(true);
        }}
        online={engine.online}
        paused={paused}
      />

      <div className="tab-content">
        {tabs.length === 0 ? (
          <Start
            name={userName}
            onNewTab={() => setNewTabOpen(true)}
            onStart={(prompt) => openTab("talk", { draft: prompt, autoSend: true, newTab: true })}
          />
        ) : (
          tabs.map((tab) => {
            const on = tab.id === activeTabKey;
            return (
              <section
                key={tab.id}
                className={`tab-panel${on ? " on" : ""}${tab.section === "talk" ? " talk" : ""}`}
                aria-hidden={!on}
              >
                {pane(tab)}
              </section>
            );
          })
        )}
      </div>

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

      <RagIndexToast />

      {onboardingOpen ? (
        <Onboarding
          onDone={(name) => {
            setUserName(name);
            try {
              localStorage.setItem("motif.name", name);
              localStorage.setItem("motif.onboarded", "1");
            } catch {
              /* storage unavailable — keep the session name */
            }
            setOnboardingOpen(false);
          }}
        />
      ) : null}

      {tabs.length > 0 || controlOpen ? (
        <RunControl
          control={controlState.control}
          jobs={controlState.jobs}
          mesh={controlState.mesh}
          open={controlOpen}
          onOpen={() => setControlOpen(true)}
          onClose={() => setControlOpen(false)}
          onPause={controlState.pause}
          onResume={controlState.resume}
          onStopRun={controlState.stopRun}
          onStopJob={controlState.stopJob}
          onRefresh={controlState.refresh}
        />
      ) : null}

      {commandOpen ? (
        <CommandPalette
          onClose={() => setCommandOpen(false)}
          commands={commands}
        />
      ) : null}

      {quickOpen ? (
        <QuickRequest
          projects={engine.snapshot?.projects ?? []}
          defaultProject={
            (activeSection === "requests" ? activeTab?.focusProject : null) ||
            engine.snapshot?.projects[0]?.id ||
            ""
          }
          onClose={() => setQuickOpen(false)}
          onCreated={(projectId) => {
            engine.refresh();
            openProject(projectId);
          }}
          onTalk={() => {
            setQuickOpen(false);
            openTab("talk");
          }}
          onAskPip={askPip}
        />
      ) : null}
    </div>
  );
}
