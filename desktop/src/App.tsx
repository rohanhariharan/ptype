import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import Settings from "./components/Settings";
import UpdateBadge from "./components/UpdateBadge";
import { allThemes, themeById } from "./lib/themes";
import ConnectModel from "./components/ConnectModel";
import CommandPalette, { type Command } from "./components/CommandPalette";
import QuickRequest from "./components/QuickRequest";
import RagIndexToast from "./components/RagIndexToast";
import Start from "./components/Start";
import Login from "./components/Login";
import { BACKDROP_DEFAULTS, type BackdropOptions } from "./components/MatrixBackdrop";
import PorchToast from "./components/PorchToast";
import Onboarding from "./components/Onboarding";
import TabBar, { type TabPerson } from "./components/TabBar";
import { useEngine } from "./lib/useEngine";
import { useControl } from "./lib/useControl";
import { api, getBase, setBase } from "./lib/api";
import type { SettingsFile } from "./lib/types";
import { isTauri, workbench } from "./lib/workbench";
import { NAV_COMMANDS } from "./lib/navigation";
import { TAB_TYPES, type AppTab } from "./lib/tabCatalog";
import type { Account, PorchState, Section, SurfaceRequest } from "./lib/types";
import Talk from "./panes/Talk";
import Todo from "./panes/Todo";
import RepoSetup from "./components/RepoSetup";
import Surface from "./panes/Surface";
import Online from "./panes/Online";
import Skills from "./panes/Skills";
import MCPs from "./panes/MCPs";
import Connectors from "./panes/Connectors";
import Background from "./panes/Background";
import Search from "./panes/Search";
import Mesh from "./panes/tachyon/Mesh";

const TABS_KEY = "typecode.tabs.v2";

/** The tab strip as it was: sections, folders, titles, previews. Drafts and
 *  running turns are deliberately not restored — they belong to a session. */
function restoreTabs(): { tabs: AppTab[]; active: string | null } {
  try {
    const raw = localStorage.getItem(TABS_KEY);
    if (!raw) return { tabs: [], active: null };
    const data = JSON.parse(raw) as { tabs?: AppTab[]; active?: string | null };
    const tabs = (data.tabs ?? [])
      .filter((tab) => tab && typeof tab.id === "string" && TAB_TYPES.some((type) => type.section === tab.section))
      .map((tab) => ({ id: tab.id, section: tab.section, projectId: tab.projectId, focusProject: tab.focusProject, title: tab.title, surface: tab.surface }));
    const active = data.active && tabs.some((tab) => tab.id === data.active) ? data.active : tabs.at(-1)?.id ?? null;
    return { tabs, active };
  } catch {
    return { tabs: [], active: null };
  }
}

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
  const restored = useRef(restoreTabs());
  const [tabs, setTabs] = useState<AppTab[]>(() => restored.current.tabs);
  const [activeTabId, setActiveTabId] = useState<string | null>(() => restored.current.active);
  const [newTabOpen, setNewTabOpen] = useState(false);
  const [userName, setUserName] = useState(() => {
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
  // Sign-in is the first screen, once. Skipping it counts as answered, so the
  // gate never reappears; Settings can reopen it.
  const [loginOpen, setLoginOpen] = useState(() => {
    try {
      return localStorage.getItem("typecode.gate") !== "1";
    } catch {
      return true;
    }
  });
  const [account, setAccount] = useState<Account | null>(null);
  const [porch, setPorch] = useState<PorchState | null>(null);
  const [porchBusy, setPorchBusy] = useState<string | null>(null);
  const [porchError, setPorchError] = useState<string | null>(null);
  const tabSeq = useRef(0);
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0] ?? null;
  const activeTabKey = activeTab?.id ?? null;
  const activeSection = activeTab?.section;

  const [base, setBaseUrl] = useState(getBase());
  const [showPip, setShowPip] = useState(() => localStorage.getItem("typecode.pip") !== "off");
  const [settingsSection, setSettingsSection] = useState<"general" | "notifications" | "provider" | "type" | "art" | "start" | "theme" | "layout" | "mascot" | "themes" | "advanced" | "legal">("general");
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "pixel");
  const [layout, setLayout] = useState(() => localStorage.getItem(LAYOUT_KEY) || "ledger");
  const [systemPrompt, setSystemPrompt] = useState(() => localStorage.getItem(SYSTEM_KEY) || "");
  const [art, setArt] = useState(() => localStorage.getItem("typecode.art") !== "off");
  const [artOptions, setArtOptions] = useState<BackdropOptions>(() => {
    try {
      const saved = localStorage.getItem("typecode.art.options");
      return saved ? { ...BACKDROP_DEFAULTS, ...(JSON.parse(saved) as Partial<BackdropOptions>) } : BACKDROP_DEFAULTS;
    } catch {
      return BACKDROP_DEFAULTS;
    }
  });
  const [tabbar, setTabbar] = useState(() => {
    const saved = localStorage.getItem("typecode.tabbar");
    return saved === "bottom" || saved === "right" || saved === "left" ? saved : "top";
  });
  /** Sidebars fold down to their icons. */
  const [tabbarCollapsed, setTabbarCollapsed] = useState(
    () => localStorage.getItem("typecode.tabbar.collapsed") === "1",
  );
  const [showHints, setShowHints] = useState(() => localStorage.getItem("typecode.start.hints") !== "off");
  const [startPlaceholder, setStartPlaceholder] = useState(
    () => localStorage.getItem("typecode.start.placeholder") || "Ask Typecode to build something…",
  );
  const [fontSans, setFontSans] = useState(() => localStorage.getItem("typecode.font.sans") || "inter");
  const [fontAccent, setFontAccent] = useState(() => {
    // The serif ids are gone; anyone still holding one gets Switzer.
    const saved = localStorage.getItem("typecode.font.accent");
    return !saved || saved === "baskerville" || saved === "cormorant" ? "switzer" : saved;
  });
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

  // ---- the settings file ------------------------------------------------
  // Text settings live in ~/.config/ptype/settings.json rather than in a form.
  // Read it at boot, re-read when the window comes back (so a hand edit lands),
  // and write through whenever the app itself changes one.
  const fileReady = useRef(false);

  const applyFile = useCallback((file: SettingsFile) => {
    const app = file.app ?? {};
    if (typeof app.theme === "string") setTheme(app.theme);
    if (typeof app.layout === "string") setLayout(app.layout);
    if (typeof app.art === "boolean") setArt(app.art);
    if (app.artOptions && typeof app.artOptions === "object") {
      setArtOptions((cur) => ({ ...cur, ...(app.artOptions as BackdropOptions) }));
    }
    if (typeof app.showHints === "boolean") setShowHints(app.showHints);
    if (typeof app.tabbar === "string") setTabbar(app.tabbar);
    if (typeof app.tabbarCollapsed === "boolean") setTabbarCollapsed(app.tabbarCollapsed);
    if (typeof app.fontSans === "string") setFontSans(app.fontSans);
    if (typeof app.fontAccent === "string") {
      setFontAccent(app.fontAccent === "baskerville" || app.fontAccent === "cormorant" ? "switzer" : app.fontAccent);
    }
    if (typeof app.showPip === "boolean") setShowPip(app.showPip);
    if (typeof file.chat?.startPlaceholder === "string") setStartPlaceholder(file.chat.startPlaceholder);
    // An empty file must not wipe a prompt the person already had locally: the
    // file is seeded empty, and this is the first launch that reads it.
    if (typeof file.chat?.systemPrompt === "string" && (file.chat.systemPrompt || !localStorage.getItem(SYSTEM_KEY))) {
      setSystemPrompt(file.chat.systemPrompt);
    }
  }, []);

  useEffect(() => {
    void api
      .reloadSettings()
      .then((r) => {
        applyFile(r.settings);
        if (r.settings.engine?.base) commitBase(r.settings.engine.base);
      })
      .catch(() => {
        /* no engine yet — the defaults stand */
      })
      .finally(() => {
        fileReady.current = true;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onFocus = () => {
      void api
        .reloadSettings()
        .then((r) => applyFile(r.settings))
        .catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [applyFile]);

  useEffect(() => {
    if (!fileReady.current) return;
    const timer = window.setTimeout(() => {
      void api
        .saveSettings({
          app: {
            theme,
            layout,
            art,
            artOptions,
            showHints,
            tabbar,
            tabbarCollapsed,
            fontSans,
            fontAccent,
            showPip,
            startPlaceholder,
          },
          chat: { systemPrompt, startPlaceholder },
        })
        .catch(() => {});
    }, 600);
    return () => window.clearTimeout(timer);
  }, [theme, layout, art, artOptions, showHints, tabbar, tabbarCollapsed, fontSans, fontAccent, showPip, startPlaceholder, systemPrompt]);

  useEffect(() => {
    document.documentElement.dataset.layout = layout;
    localStorage.setItem(LAYOUT_KEY, layout);
  }, [layout]);

  useEffect(() => {
    localStorage.setItem(SYSTEM_KEY, systemPrompt);
  }, [systemPrompt]);

  // Customization: two font stacks and the backdrop, all applied to :root.
  useEffect(() => {
    const stacks: Record<string, string> = {
      inter: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
      switzer: '"Switzer", "Inter", -apple-system, system-ui, sans-serif',
      system: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
    };
    document.documentElement.style.setProperty("--font-sans", stacks[fontSans] ?? stacks.inter);
    localStorage.setItem("typecode.font.sans", fontSans);
  }, [fontSans]);

  useEffect(() => {
    // Headings are Switzer now: the serif was the last thing in the app that
    // did not match the wordmark.
    const stacks: Record<string, string> = {
      switzer: '"Switzer", "Inter", -apple-system, system-ui, sans-serif',
      inter: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
      system: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
    };
    document.documentElement.style.setProperty("--font-accent", stacks[fontAccent] ?? stacks.switzer);
    localStorage.setItem("typecode.font.accent", fontAccent);
  }, [fontAccent]);

  useEffect(() => {
    localStorage.setItem("typecode.art", art ? "on" : "off");
  }, [art]);

  useEffect(() => {
    localStorage.setItem("typecode.art.options", JSON.stringify(artOptions));
  }, [artOptions]);

  useEffect(() => {
    localStorage.setItem("typecode.start.hints", showHints ? "on" : "off");
  }, [showHints]);

  useEffect(() => {
    localStorage.setItem("typecode.tabbar", tabbar);
    // Collapsing only means something for a sidebar.
    if (tabbar === "top" || tabbar === "bottom") setTabbarCollapsed(false);
  }, [tabbar]);

  useEffect(() => {
    localStorage.setItem("typecode.tabbar.collapsed", tabbarCollapsed ? "1" : "0");
  }, [tabbarCollapsed]);

  useEffect(() => {
    localStorage.setItem("typecode.start.placeholder", startPlaceholder);
  }, [startPlaceholder]);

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
    // read by index.html before the bundle loads, so the first paint is right
    localStorage.setItem("ptype.mode", def.mode);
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
      const chord = e.key.toLowerCase();
      // ⌘⌥O is the room, and it is the one shortcut that carries alt — so it
      // has to be matched before the guard that throws alt chords away.
      if ((e.metaKey || e.ctrlKey) && e.altKey && chord === "o") {
        e.preventDefault();
        setNewTabOpen(false);
        setQuickOpen(false);
        setCommandOpen(false);
        openTab("online");
        return;
      }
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
        setCommandOpen((v) => !v);
        return;
      }
      if (key === ",") {
        e.preventDefault();
        setNewTabOpen(false);
        setQuickOpen(false);
        setCommandOpen(false);
        openSettings();
        return;
      }
      if (key === "k") {
        e.preventDefault();
        setNewTabOpen(false);
        setQuickOpen(false);
        setCommandOpen((v) => !v);
        return;
      }
      if (key === "n" && e.shiftKey) {
        e.preventDefault();
        setNewTabOpen(false);
        setCommandOpen(false);
        setQuickOpen(true);
        return;
      }
      if (key === "n") {
        e.preventDefault();
        setCommandOpen(false);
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

  // The strip survives a relaunch: losing every open chat because the app was
  // restarted is not a state a person can trust.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const keep = tabs.map((tab) => ({
          id: tab.id,
          section: tab.section,
          projectId: tab.projectId,
          focusProject: tab.focusProject,
          title: tab.title,
          surface: tab.surface,
        }));
        localStorage.setItem(TABS_KEY, JSON.stringify({ tabs: keep, active: activeTabId }));
      } catch {
        /* storage full: the tabs still work this session */
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [tabs, activeTabId]);

  useEffect(() => {
    localStorage.setItem("typecode.pip", showPip ? "on" : "off");
  }, [showPip]);

  /**
   * Watch the Porch lobby. A knock is the one thing here that cannot wait for a
   * refresh, so it polls fast while the Porch is up and idles when it is not —
   * and re-subscribes the moment that changes, or a knock could sit unseen for
   * the length of the slow interval.
   */
  useEffect(() => {
    if (!engine.online) return;
    let alive = true;
    const tick = async () => {
      try {
        const state = await api.porch();
        if (alive) setPorch(state);
      } catch {
        /* engine restarting */
      }
    };
    void tick();
    const every = porch?.enabled ? 1500 : 12_000;
    const timer = setInterval(() => void tick(), every);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [engine.online, porch?.enabled]);

  async function startPorch() {
    setPorchError(null);
    try {
      setPorch(await api.porchOpen());
    } catch (err) {
      // Usually the port is taken by another copy of the app.
      setPorchError(err instanceof Error ? err.message : "Could not open the Porch.");
    }
  }

  async function stopPorch() {
    setPorchError(null);
    try {
      setPorch(await api.porchClose());
    } catch {
      /* the listener is already down */
    }
  }

  async function refreshPorch() {
    try {
      setPorch(await api.porch());
    } catch {
      /* engine restarting */
    }
  }

  async function removeGuest(id: string) {
    try {
      setPorch(await api.porchKick(id));
    } catch {
      /* already gone */
    }
  }

  async function answerKnock(id: string, allow: boolean) {
    setPorchBusy(id);
    try {
      const next = allow ? await api.porchAllow(id) : await api.porchDeny(id);
      setPorch(next);
    } catch {
      /* the knock expired between click and answer */
    } finally {
      setPorchBusy(null);
    }
  }

  // Typecode ▸ Settings in the macOS menu bar (⌘,) opens the tab. The web
  // build has no menu, so the listener only exists inside the app.
  useEffect(() => {
    if (!isTauri()) return;
    let stop: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen("typecode://settings", () => openSettings()).then((un) => {
        stop = un;
      }),
    );
    return () => stop?.();
    // openSettings reads the tab list through openTab; rebinding is harmless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openSettings(section: "general" | "notifications" | "provider" | "type" | "art" | "start" | "theme" | "layout" | "mascot" | "themes" | "advanced" | "legal" = "general") {
    setSettingsSection(section);
    // The sign-in screen covers the app, so asking for Settings has to outrank
    // it — otherwise Typecode ▸ Settings looks broken on a fresh install. The
    // gate counts as answered; Account › Sign in reopens it.
    if (loginOpen) {
      try {
        localStorage.setItem("typecode.gate", "1");
      } catch {
        /* storage unavailable — the gate returns next launch */
      }
      setLoginOpen(false);
    }
    openTab("settings");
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
      run: () => openSettings("type"),
    },
    {
      id: "settings-model",
      label: "Provider settings",
      group: "Do",
      keywords: "settings provider api key endpoint",
      run: () => openSettings("provider"),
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
      case "todo":
        return <Todo />;
      case "surface":
        return <Surface surface={tab.surface} />;
      case "talk":
        return (
          <Talk
            tabId={tab.id}
            engine={engine}
            onOpenSection={go}
            onOpenProject={openProject}
            onChooseModel={() => setModelOpen(true)}
            projectId={tab.projectId}
            onProjectChange={(project) => patchTab(tab.id, { projectId: project.id })}
            onTitle={(title) => patchTab(tab.id, { title })}
            onWorking={(working) => patchTab(tab.id, { working })}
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
      case "online":
        return (
          <Online
            porch={porch}
            busy={porchBusy}
            onStart={() => void startPorch()}
            onStop={() => void stopPorch()}
            onAllow={(id) => void answerKnock(id, true)}
            onDeny={(id) => void answerKnock(id, false)}
            onKick={(id) => void removeGuest(id)}
            onRefresh={() => void refreshPorch()}
            error={porchError}
          />
        );
      case "settings":
        return (
          <Settings
            key={settingsSection}
            engine={engine}
            base={base}
            theme={theme}
            onTheme={setTheme}
            layout={layout}
            onLayout={setLayout}
            initialSection={settingsSection}
            showPip={showPip}
            onShowPip={setShowPip}
            art={art}
            onArt={setArt}
            artOptions={artOptions}
            onArtOptions={setArtOptions}
            showHints={showHints}
            onShowHints={setShowHints}
            tabbar={tabbar}
            onTabbar={setTabbar}
            tabbarCollapsed={tabbarCollapsed}
            onTabbarCollapsed={setTabbarCollapsed}
            fontSans={fontSans}
            onFontSans={setFontSans}
            fontAccent={fontAccent}
            onFontAccent={setFontAccent}
            onModels={() => setModelOpen(true)}
            onSignIn={() => setLoginOpen(true)}
            onOnline={() => openTab("online")}
          />
        );
      case "tachyon":
        return <Mesh engine={engine} />;
      default:
        return null;
    }
  }

  /** The room, as the tab bar draws it: the host first, then whoever is in. */
  const people: TabPerson[] =
    porch?.enabled && porch.guests.length
      ? [
          {
            id: "porch-host",
            handle: porch.host?.handle || "you",
            initials: porch.host?.initials || "YO",
            hue: porch.host?.hue ?? 220,
            host: true,
            at: porch.room.since,
          },
          ...porch.guests,
        ].slice(0, 6) // past six the row would eat the tab bar; Online holds the rest
      : [];

  /** The gate has been answered — signed in, or deliberately not. */
  function finishLogin(next: Account | null) {
    try {
      localStorage.setItem("typecode.gate", "1");
    } catch {
      /* storage unavailable — the gate returns next launch, which is harmless */
    }
    setAccount(next);
    if (next?.name && !userName) {
      try {
        localStorage.setItem("typecode.name", next.name);
      } catch {
        /* ignore */
      }
      setUserName(next.name);
    }
    setLoginOpen(false);
  }

  return (
    <div
      className={`app${tabbar === "bottom" ? " tabbar-bottom" : ""}${tabbar === "right" ? " tabbar-right" : ""}${
        tabbar === "left" ? " tabbar-left" : ""
      }${tabbarCollapsed && (tabbar === "left" || tabbar === "right") ? " tabbar-collapsed" : ""}`}
    >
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
        people={people}
        side={tabbar === "left" || tabbar === "right" ? tabbar : null}
        collapsed={tabbarCollapsed}
        onToggleCollapse={() => setTabbarCollapsed((v) => !v)}
      />

      <div className="tab-content">
        {tabs.length === 0 ? (
          <Start
            art={art}
            artOptions={artOptions}
            hints={showHints}
            placeholder={startPlaceholder}
            name={userName || account?.name || ""}
            onNewTab={() => setNewTabOpen(true)}
            onStart={(prompt) => openTab("talk", { draft: prompt, autoSend: true, newTab: true })}
            onOpenFolder={() => void openRepository()}
            onOnline={() => openTab("online")}
            onPorch={() => {
              openTab("online");
              if (!porch?.enabled) void startPorch();
            }}
            porchOpen={!!porch?.enabled}
            repoError={repoError}
          />
        ) : (
          tabs.map((tab) => {
            const on = tab.id === activeTabKey;
            return (
              <section
                key={tab.id}
                className={`tab-panel${on ? " on" : ""}${tab.section === "talk" ? " is-talk" : ""}${tab.section === "surface" ? " is-surface" : ""}`}
                aria-hidden={!on}
              >
                {/* A preview iframe keeps painting after its panel is
                    display:none in WebKit, covering whichever tab is open.
                    Surface panes are mounted only while active. */}
                {on || tab.section !== "surface" ? pane(tab) : null}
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

      {/* The room already shows the knock inline; only interrupt elsewhere. */}
      {porch?.pending.length && activeSection !== "online" ? (
        <div className="porch-stack">
          {porch.pending.slice(0, 3).map((request) => (
            <PorchToast
              key={request.id}
              request={request}
              busy={porchBusy === request.id}
              onAllow={() => void answerKnock(request.id, true)}
              onDeny={() => void answerKnock(request.id, false)}
            />
          ))}
        </div>
      ) : null}

      <RagIndexToast />

      {loginOpen ? <Login onDone={finishLogin} /> : null}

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
