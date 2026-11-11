import { useEffect, useRef, useState } from "react";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import Settings from "./components/Settings";
import UpdateBadge from "./components/UpdateBadge";
import { allThemes, themeById } from "./lib/themes";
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
import { api, getBase, setBase } from "./lib/api";
import { isTauri, workbench } from "./lib/workbench";
import { NAV_COMMANDS } from "./lib/navigation";
import { TAB_TYPES, type AppTab } from "./lib/tabCatalog";
import type { Section, SurfaceRequest } from "./lib/types";
import Overview from "./panes/Overview";
import Talk from "./panes/Talk";
import Requests from "./panes/Requests";
import RepoSetup from "./components/RepoSetup";
import Surface from "./panes/Surface";
import Skills from "./panes/Skills";
import MCPs from "./panes/MCPs";
import Connectors from "./panes/Connectors";
import Background from "./panes/Background";
import Search from "./panes/Search";
import Mesh from "./panes/tachyon/Mesh";

const THEME_KEY = "ptype.theme";
const LAYOUT_KEY = "ptype.layout.v2";
const SYSTEM_KEY = "typecode.system";
const APP_LAYOUTS = [
  { id: "comfortable", name: "Comfortable" },
  { id: "ledger", name: "Ledger" },
  { id: "broadsheet", name: "Broadsheet" },
] as const;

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
  const [userName] = useState(() => {
    try {
      return localStorage.getItem("typecode.name") ?? "";
    } catch {
      return "";
    }
  });
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    try {
      return localStorage.getItem("typecode.welcome") !== "1";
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
  const [showPip, setShowPip] = useState(() => localStorage.getItem("typecode.pip") !== "off");
  const [settingsSection, setSettingsSection] = useState<"general" | "model" | "appearance" | "integrations" | "legal">("general");
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [controlOpen, setControlOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "pixel");
  const [layout, setLayout] = useState(() => localStorage.getItem(LAYOUT_KEY) || "ledger");
  const [systemPrompt, setSystemPrompt] = useState(() => localStorage.getItem(SYSTEM_KEY) || "");
  const [modelOpen, setModelOpen] = useState(false);
  const modelPrompted = useRef(false);
  const [finishedBadge, setFinishedBadge] = useState(0);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [repoSetup, setRepoSetup] = useState<{ path: string; name: string } | null>(null);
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
    localStorage.setItem(SYSTEM_KEY, systemPrompt);
  }, [systemPrompt]);

  useEffect(() => {
    const root = document.documentElement;
    const def = themeById(theme);
    if (!def) {
      if (theme !== "pixel") setTheme("pixel");
      return;
    }
    // Built-ins live in theme.css; custom palettes are just five inline vars.
    for (const key of ["--r1", "--r2", "--r3", "--r4", "--r5", "--ember"]) root.style.removeProperty(key);
    if (def.custom) {
      delete root.dataset.theme;
      def.colors.slice(0, 5).forEach((c, i) => root.style.setProperty(`--r${i + 1}`, c));
      root.style.setProperty("--ember", def.ember ?? def.colors[0]);
    } else if (theme && theme !== "ember") {
      root.dataset.theme = theme;
    } else {
      delete root.dataset.theme;
    }
    if (def.mode === "light") root.dataset.mode = "light";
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
      // Control+C opens the palette — unless the person is typing or copying
      // a selection, where it must stay the normal copy shortcut.
      if (key === "c" && e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const el = e.target as HTMLElement | null;
        const typing =
          !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
        const selected = window.getSelection()?.toString().trim();
        if (typing || selected) return;
        e.preventDefault();
        setNewTabOpen(false);
        setQuickOpen(false);
        setSettings(false);
        setCommandOpen((v) => !v);
        return;
      }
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
    if (activeSection === "requests" || activeSection === "talk") setFinishedBadge(0);
  }, [activeSection]);

  // A finished Talk turn: chime in Talk, then ask for attention at the dock
  // (and add to the badge) when the person is elsewhere or the app is hidden.
  useEffect(() => {
    const onChatFinished = () => {
      const focused = document.visibilityState === "visible" && document.hasFocus();
      if (!focused || activeSection !== "talk") setFinishedBadge((n) => n + 1);
      if (!focused) {
        try {
          void getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
        } catch {
          /* browser preview — no native window */
        }
      }
    };
    window.addEventListener("typecode:chat-finished", onChatFinished);
    return () => window.removeEventListener("typecode:chat-finished", onChatFinished);
  }, [activeSection]);

  // Returning to the app with Talk or Requests in front clears the unread badge.
  useEffect(() => {
    const clear = () => {
      if (
        document.visibilityState === "visible" &&
        document.hasFocus() &&
        (activeSection === "talk" || activeSection === "requests")
      ) {
        setFinishedBadge(0);
      }
    };
    window.addEventListener("focus", clear);
    document.addEventListener("visibilitychange", clear);
    clear();
    return () => {
      window.removeEventListener("focus", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, [activeSection]);

  function nextTabId(): string {
    tabSeq.current += 1;
    return `tab_${Date.now().toString(36)}_${tabSeq.current.toString(36)}`;
  }

  /** Open a surface. Internal navigation reuses an existing tab of that type;
   *  the new-tab menu passes `newTab: true` so you can deliberately have two. */
  function openTab(
    section: Section,
    opts: {
      focusProject?: string | null;
      projectId?: string;
      draft?: string;
      autoSend?: boolean;
      surface?: SurfaceRequest;
      title?: string;
      newTab?: boolean;
    } = {},
  ) {
    if (!TAB_TYPES.some((tab) => tab.section === section)) return;
    if (!opts.newTab) {
      const existing = tabs.find((tab) => tab.section === section);
      if (existing) {
        const patch: Partial<AppTab> = {};
        if (opts.focusProject !== undefined) patch.focusProject = opts.focusProject;
        if (opts.projectId !== undefined) patch.projectId = opts.projectId;
        if (opts.title !== undefined) patch.title = opts.title;
        if (opts.draft !== undefined) patch.draft = opts.draft;
        if (opts.autoSend !== undefined) patch.autoSend = opts.autoSend;
        if (opts.surface !== undefined) {
          patch.surface = opts.surface;
          patch.title = opts.title;
        }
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
      projectId: opts.projectId,
      draft: opts.draft,
      autoSend: opts.autoSend,
      surface: opts.surface,
      title: opts.title,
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

  /** A project folder opens as a chat bound to it, reusing that project's tab. */
  function openProjectChat(project: { id: string; title: string }, draft?: string) {
    const existing = tabs.find((tab) => tab.section === "talk" && tab.projectId === project.id);
    if (existing) {
      setTabs((cur) =>
        cur.map((tab) =>
          tab.id === existing.id
            ? {
                ...tab,
                projectId: project.id,
                title: project.title,
                ...(draft !== undefined ? { draft, autoSend: false } : {}),
              }
            : tab,
        ),
      );
      setActiveTabId(existing.id);
      setNewTabOpen(false);
      return;
    }
    openTab("talk", {
      projectId: project.id,
      title: project.title,
      draft,
      newTab: true,
    });
  }

  /** Pick a local repository and attach it to a project. The engine creates an
   *  isolated worktree; the person's own checkout is untouched. */
  async function openRepository() {
    setRepoError(null);
    try {
      let picked: string | null = null;
      if (isTauri()) {
        const home = await workbench.root().catch(() => "");
        picked = await workbench.pickFolder(home);
      } else {
        picked = window.prompt("Repository folder path");
      }
      if (!picked) return;
      const result = await api.openRepo(picked);
      engine.refresh();
      if (result.reused) {
        openProjectChat(result.project);
      } else {
        openProject(result.project.id);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : typeof err === "string" ? err : "";
      const missing = /not a git repository:\s*([^\n]+)/i.exec(message);
      if (missing) {
        const path = missing[1].replace(/\s+Pick a folder.*$/i, "").trim();
        setRepoSetup({ path, name: path.split("/").filter(Boolean).pop() || "project" });
        setRepoError(null);
        return;
      }
      setRepoError(message || "could not open that folder");
    }
  }

  function repoReady(project: { id: string; title: string }) {
    setRepoSetup(null);
    engine.refresh();
    openProjectChat(project, `I just set up ${project.title}. `);
  }

  /** The agent opened a surface; show it as a normal tab, not a menu item. */
  function openSurface(surface: SurfaceRequest) {
    openTab("surface", {
      surface,
      title:
        surface.kind === "markdown" || surface.kind === "code"
          ? surface.path?.split("/").pop() ||
            surface.label ||
            (surface.kind === "code" ? "Code" : "Markdown")
          : surface.label || (surface.kind === "browser" ? "Preview" : "Terminal"),
    });
  }

  const seenSurface = useRef("");
  useEffect(() => {
    const s = engine.snapshot?.surface;
    if (!s?.id || seenSurface.current === s.id) return;
    seenSurface.current = s.id;
    // Reopen the last surface (but not one from a previous day).
    if (s.ts && Date.now() - s.ts > 24 * 60 * 60 * 1000) return;
    openSurface(s);
  }, [engine.snapshot?.surface?.id]);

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

  useEffect(() => {
    localStorage.setItem("typecode.pip", showPip ? "on" : "off");
  }, [showPip]);

  function openSettings(section: "general" | "model" | "appearance" | "integrations" | "legal" = "general") {
    setSettingsSection(section);
    setSettings(true);
  }

  function cycleTab(dir: number) {
    if (!tabs.length) return;
    const i = Math.max(0, tabs.findIndex((t) => t.id === activeTabKey));
    setActiveTabId(tabs[(i + dir + tabs.length) % tabs.length].id);
  }

  function talkCommand(action: string, value?: string | number | boolean) {
    const mounted =
      tabs.find((t) => t.id === activeTabKey && t.section === "talk") ??
      tabs.find((t) => t.section === "talk");
    if (mounted) {
      setActiveTabId(mounted.id);
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("typecode:talk", { detail: { action, value } })), 80);
      return;
    }
    openTab("talk");
    window.setTimeout(() => window.dispatchEvent(new CustomEvent("typecode:talk", { detail: { action, value } })), 140);
  }

  function cycleTheme(dir = 1) {
    const list = allThemes();
    const i = Math.max(0, list.findIndex((t) => t.id === theme));
    setTheme(list[(i + dir + list.length) % list.length].id);
  }

  function toggleThemeMode() {
    const def = themeById(theme);
    const next = allThemes().find((t) => t.mode !== (def?.mode ?? "dark"));
    if (next) setTheme(next.id);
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
      run: () => openSettings("general"),
    },
    {
      id: "settings-appearance",
      label: "Appearance & themes",
      group: "Do",
      keywords: "settings colours colors palette custom theme appearance",
      run: () => openSettings("appearance"),
    },
    {
      id: "settings-model",
      label: "Model settings",
      group: "Do",
      keywords: "settings provider api key endpoint",
      run: () => openSettings("model"),
    },
    {
      id: "settings-integrations",
      label: "Obsidian & Notion integrations",
      group: "Do",
      keywords: "settings obsidian notion export integrations vault",
      run: () => openSettings("integrations"),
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
    {
      id: "stop-all",
      label: "Stop all running work",
      group: "Control",
      keywords: "stop kill all runs jobs agents abort",
      run: () => void controlState.stopAll(),
    },
    {
      id: "close-tab",
      label: "Close current tab",
      group: "Tabs",
      keywords: "close window",
      hint: "⌘W",
      run: () => {
        if (activeTabKey) closeTab(activeTabKey);
      },
    },
    {
      id: "next-tab",
      label: "Next tab",
      group: "Tabs",
      keywords: "switch cycle right",
      run: () => cycleTab(1),
    },
    {
      id: "prev-tab",
      label: "Previous tab",
      group: "Tabs",
      keywords: "switch cycle left",
      run: () => cycleTab(-1),
    },
    {
      id: "new-talk-tab",
      label: "New Talk tab",
      group: "Tabs",
      keywords: "talk chat pip new",
      run: () => openTab("talk", { newTab: true }),
    },
    {
      id: "new-requests-tab",
      label: "New Requests tab",
      group: "Tabs",
      keywords: "requests inbox new",
      run: () => openTab("requests", { newTab: true }),
    },
    ...APP_LAYOUTS.map((l) => ({
      id: `layout-${l.id}`,
      label: `Layout: ${l.name}`,
      group: "Appearance",
      keywords: `layout ${l.id} density cards rows`,
      hint: layout === l.id ? "on" : undefined,
      run: () => setLayout(l.id),
    })),
    {
      id: "theme-mode",
      label: themeById(theme)?.mode === "light" ? "Switch to a dark theme" : "Switch to a light theme",
      group: "Appearance",
      keywords: "theme light dark mode invert",
      run: toggleThemeMode,
    },
    {
      id: "theme-next",
      label: "Next theme",
      group: "Appearance",
      keywords: "theme palette colour color cycle",
      run: () => cycleTheme(1),
    },
    {
      id: "theme-prev",
      label: "Previous theme",
      group: "Appearance",
      keywords: "theme palette colour color cycle",
      run: () => cycleTheme(-1),
    },
    ...allThemes().map((t) => ({
      id: `theme-${t.id}`,
      label: `Theme: ${t.name}`,
      group: "Appearance",
      keywords: `theme palette colour color ${t.mode} ${t.custom ? "custom" : ""}`,
      hint: theme === t.id ? "on" : undefined,
      run: () => setTheme(t.id),
    })),
    {
      id: "talk-clear",
      label: "Talk: Clear conversation",
      group: "Talk",
      keywords: "talk chat clear new reset",
      run: () => talkCommand("clear"),
    },
    {
      id: "talk-focus",
      label: "Talk: Focus prompt",
      group: "Talk",
      keywords: "talk chat composer input focus",
      run: () => talkCommand("focus"),
    },
    {
      id: "talk-stop",
      label: "Talk: Stop this turn",
      group: "Talk",
      keywords: "talk chat stop abort",
      run: () => talkCommand("stop"),
    },
    {
      id: "talk-model",
      label: "Talk: Choose model",
      group: "Talk",
      keywords: "talk chat model endpoint provider",
      run: () => setModelOpen(true),
    },
    ...[
      ["talk", "Talk"],
      ["code", "Code"],
      ["plan", "Plan"],
      ["explain", "Explain"],
      ["research", "Research"],
    ].map(([id, label]) => ({
      id: `talk-mode-${id}`,
      label: `Talk mode: ${label}`,
      group: "Talk mode",
      keywords: `mode ${id} ${label} reply`,
      run: () => talkCommand("mode", id),
    })),
    ...[
      ["0", "Low"],
      ["1", "Medium"],
      ["2", "High"],
      ["3", "Deep"],
      ["4", "Max"],
    ].map(([value, label]) => ({
      id: `talk-thinking-${value}`,
      label: `Thinking: ${label}`,
      group: "Thinking",
      keywords: `thinking depth reasoning ${label}`,
      run: () => talkCommand("thinking", Number(value)),
    })),
    {
      id: "talk-automode-on",
      label: "Automode: On",
      group: "Thinking",
      keywords: "automode auto run confirm",
      run: () => talkCommand("automode", true),
    },
    {
      id: "talk-automode-off",
      label: "Automode: Off",
      group: "Thinking",
      keywords: "automode auto run confirm",
      run: () => talkCommand("automode", false),
    },
  ];

  function pane(tab: AppTab) {
    switch (tab.section) {
      case "overview":
        return (
          <Overview
            engine={engine}
            go={go}
            onOpenProject={(id) => {
              const project = engine.snapshot?.projects.find((p) => p.id === id);
              if (project) openProjectChat(project);
              else openProject(id);
            }}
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
      case "surface":
        return <Surface surface={tab.surface} />;
      case "talk":
        return (
          <Talk
            engine={engine}
            onOpenSection={go}
            onOpenProject={openProject}
            onOpenControl={() => setControlOpen(true)}
            onChooseModel={() => setModelOpen(true)}
            projectId={tab.projectId}
            onProjectChange={(project) => patchTab(tab.id, { projectId: project.id, title: project.title })}
            draft={tab.draft}
            autoSend={tab.autoSend}
            onDraftUsed={() => patchTab(tab.id, { draft: undefined, autoSend: false })}
            showPip={showPip}
            systemPrompt={systemPrompt}
          />
        );
      case "skills":
        return <Skills />;
      case "mcps":
        return <MCPs engine={engine} />;
      case "connectors":
        return <Connectors />;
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
            onOpenFolder={() => void openRepository()}
            repoError={repoError}
          />
        ) : (
          tabs.map((tab) => {
            const on = tab.id === activeTabKey;
            return (
              <section
                key={tab.id}
                className={`tab-panel${on ? " on" : ""}${tab.section === "talk" ? " talk" : ""}${tab.section === "surface" ? " surface" : ""}`}
                aria-hidden={!on}
              >
                {pane(tab)}
              </section>
            );
          })
        )}
      </div>

      {repoSetup ? (
        <RepoSetup
          path={repoSetup.path}
          name={repoSetup.name}
          onClose={() => setRepoSetup(null)}
          onCreated={repoReady}
        />
      ) : null}

      {settings ? (
        <Settings
          engine={engine}
          base={base}
          onBase={commitBase}
          theme={theme}
          onTheme={setTheme}
          layout={layout}
          onLayout={setLayout}
          initialSection={settingsSection}
          showPip={showPip}
          onShowPip={setShowPip}
          systemPrompt={systemPrompt}
          onSystemPrompt={setSystemPrompt}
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
          onDone={() => {
            try {
              localStorage.setItem("typecode.welcome", "1");
            } catch {
              /* storage unavailable — keep the session open */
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
      <UpdateBadge />
    </div>
  );
}
