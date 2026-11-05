import { useEffect, useMemo, useRef, useState } from "react";
import { basicSetup } from "codemirror";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { isTauri, workbench, type WbEntry } from "../lib/workbench";
import "./workbench.css";

type LogKind = "info" | "ok" | "error";
type PanelTab = "output" | "problems";

interface LogLine {
  id: number;
  at: string;
  kind: LogKind;
  text: string;
}

interface TabInfo {
  path: string;
  text: string;
  saved: string;
  dirty: boolean;
}

const MOD =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";
const MAX_LOG = 160;

const FILE_TYPES: Record<string, { label: string; color: string }> = {
  ts: { label: "TS", color: "#3178c6" },
  tsx: { label: "TSX", color: "#1e8ea8" },
  js: { label: "JS", color: "#a88b00" },
  jsx: { label: "JSX", color: "#1e8ea8" },
  mjs: { label: "JS", color: "#a88b00" },
  cjs: { label: "JS", color: "#a88b00" },
  json: { label: "JSON", color: "#b8860b" },
  md: { label: "MD", color: "#5f6b7a" },
  mdx: { label: "MDX", color: "#5f6b7a" },
  css: { label: "CSS", color: "#2f6fbf" },
  scss: { label: "SCSS", color: "#2f6fbf" },
  less: { label: "LESS", color: "#2f6fbf" },
  html: { label: "HTML", color: "#c25a2e" },
  htm: { label: "HTML", color: "#c25a2e" },
  py: { label: "PY", color: "#3a6b8a" },
  rs: { label: "RS", color: "#a65a3a" },
  sh: { label: "SH", color: "#5f6b7a" },
  bash: { label: "SH", color: "#5f6b7a" },
  zsh: { label: "SH", color: "#5f6b7a" },
  yml: { label: "YML", color: "#8a5a8a" },
  yaml: { label: "YAML", color: "#8a5a8a" },
  toml: { label: "TOML", color: "#8a5a3a" },
  xml: { label: "XML", color: "#8a5a3a" },
  svg: { label: "SVG", color: "#b8860b" },
  sql: { label: "SQL", color: "#3a6b8a" },
  go: { label: "GO", color: "#1e8ea8" },
  rb: { label: "RB", color: "#a65a3a" },
  java: { label: "JAVA", color: "#a65a3a" },
  c: { label: "C", color: "#2f6fbf" },
  h: { label: "H", color: "#2f6fbf" },
  cpp: { label: "CPP", color: "#2f6fbf" },
  hpp: { label: "HPP", color: "#2f6fbf" },
  swift: { label: "SWFT", color: "#c25a2e" },
  kt: { label: "KT", color: "#8a5a8a" },
  lua: { label: "LUA", color: "#2f6fbf" },
  php: { label: "PHP", color: "#8a5a8a" },
  vue: { label: "VUE", color: "#1e8ea8" },
  svelte: { label: "SVEL", color: "#c25a2e" },
  png: { label: "IMG", color: "#5f6b7a" },
  jpg: { label: "IMG", color: "#5f6b7a" },
  jpeg: { label: "IMG", color: "#5f6b7a" },
  gif: { label: "IMG", color: "#5f6b7a" },
  webp: { label: "IMG", color: "#5f6b7a" },
  ico: { label: "ICO", color: "#5f6b7a" },
  lock: { label: "LOCK", color: "#5f6b7a" },
  txt: { label: "TXT", color: "#5f6b7a" },
  env: { label: "ENV", color: "#8a5a8a" },
};

const wbTheme = EditorView.theme(
  {
    "&": {
      height: "100%",
      backgroundColor: "transparent",
      color: "var(--wb-code)",
      fontSize: "11.5px",
    },
    ".cm-scroller": {
      fontFamily: "var(--font-mono)",
      lineHeight: "21.5px",
      overflow: "auto",
    },
    ".cm-content": {
      padding: "18px 26px 40px 16px",
      caretColor: "var(--r4)",
      minHeight: "100%",
    },
    ".cm-gutters": {
      backgroundColor: "transparent",
      color: "var(--wb-gutter)",
      border: "none",
      borderRight: "1px solid var(--hair)",
      paddingLeft: "10px",
    },
    ".cm-lineNumbers .cm-gutterElement": {
      padding: "0 10px 0 0",
      minWidth: "34px",
    },
    ".cm-activeLine": { backgroundColor: "var(--wb-active)" },
    ".cm-activeLineGutter": {
      backgroundColor: "transparent",
      color: "var(--wb-gutter-active)",
    },
    ".cm-selectionBackground, ::selection": {
      backgroundColor: "var(--wb-selection) !important",
    },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--r4)" },
    "&.cm-focused": { outline: "none" },
    ".cm-panels": {
      backgroundColor: "var(--wb-panel-bg)",
      color: "var(--wb-code)",
    },
    ".cm-tooltip": {
      backgroundColor: "var(--wb-panel-bg)",
      border: "1px solid var(--hair-2)",
      color: "var(--wb-code)",
    },
    ".cm-foldPlaceholder": {
      backgroundColor: "var(--glass-2)",
      border: "1px solid var(--hair)",
      color: "var(--muted)",
    },
  },
  { dark: true },
);

const wbHighlight = HighlightStyle.define([
  { tag: tags.comment, color: "var(--wb-syn-comment)", fontStyle: "italic" },
  {
    tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword],
    color: "var(--wb-syn-keyword)",
  },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
    color: "var(--wb-syn-fn)",
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.regexp],
    color: "var(--wb-syn-string)",
  },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--wb-syn-num)" },
  {
    tag: [tags.typeName, tags.className, tags.namespace],
    color: "var(--wb-syn-type)",
  },
  {
    tag: [tags.propertyName, tags.attributeName],
    color: "var(--wb-syn-prop)",
  },
  { tag: [tags.punctuation, tags.bracket], color: "var(--wb-syn-punct)" },
  { tag: tags.variableName, color: "var(--wb-code)" },
  {
    tag: [tags.heading, tags.strong],
    color: "var(--wb-ink)",
    fontWeight: "600",
  },
  { tag: [tags.link, tags.url], color: "var(--wb-syn-fn)" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.invalid, color: "var(--r1)" },
]);

function extensionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function languageFor(path: string): Extension {
  const ext = extensionOf(path);
  switch (ext) {
    case "ts":
      return javascript({ typescript: true });
    case "tsx":
      return javascript({ typescript: true, jsx: true });
    case "jsx":
      return javascript({ jsx: true });
    case "js":
    case "mjs":
    case "cjs":
      return javascript();
    case "json":
      return json();
    case "md":
    case "mdx":
      return markdown();
    case "css":
    case "scss":
    case "less":
      return css();
    case "html":
    case "htm":
      return html();
    case "py":
      return python();
    case "rs":
      return rust();
    default:
      return [];
  }
}

function languageLabel(path: string | null): string {
  if (!path) return "Plain Text";
  const ext = extensionOf(path);
  switch (ext) {
    case "ts":
      return "TypeScript";
    case "tsx":
      return "TypeScript JSX";
    case "js":
    case "mjs":
    case "cjs":
      return "JavaScript";
    case "jsx":
      return "JavaScript JSX";
    case "json":
      return "JSON";
    case "md":
    case "mdx":
      return "Markdown";
    case "css":
    case "scss":
    case "less":
      return "CSS";
    case "html":
    case "htm":
      return "HTML";
    case "py":
      return "Python";
    case "rs":
      return "Rust";
    default:
      return "Plain Text";
  }
}

function createEmptyState(): EditorState {
  return EditorState.create({
    doc: "",
    extensions: [
      basicSetup,
      EditorState.tabSize.of(2),
      EditorView.editable.of(false),
      EditorState.readOnly.of(true),
      wbTheme,
      syntaxHighlighting(wbHighlight),
    ],
  });
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function prettyPath(path: string): string {
  return path
    .replace(/^\/Users\/[^/]+/, "~")
    .replace(/^\/home\/[^/]+/, "~")
    .replace(/^\/var\/folders\/[^/]+\/[^/]+\/T\/?/, "");
}

function relativePath(path: string, root: string): string {
  if (root && path.startsWith(root + "/")) return path.slice(root.length + 1);
  return prettyPath(path);
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function FileTypeIcon({ path, size = 16 }: { path: string; size?: number }) {
  const type = FILE_TYPES[extensionOf(path)];
  const color = type?.color ?? "#4b5563";
  const label = type?.label ?? "";
  const fontSize = label.length > 3 ? 5.4 : 6.6;
  return (
    <svg
      className="wb-file-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        d="M6 2a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6H6z"
        fill={color}
      />
      <path d="M14 2l6 6h-4a2 2 0 0 1-2-2V2z" fill="#fff" fillOpacity=".45" />
      {label ? (
        <text
          x="50%"
          y="70%"
          textAnchor="middle"
          fill="#fff"
          fontFamily="-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',system-ui,sans-serif"
          fontSize={fontSize}
          fontWeight="700"
        >
          {label}
        </text>
      ) : null}
      <path
        d="M6 2a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6H6z"
        fill="none"
        stroke="rgba(255,255,255,.2)"
        strokeWidth=".6"
      />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg
      className="wb-folder-icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 7.5h6l2 2h9v9.5h-17z" />
    </svg>
  );
}

function Keycaps({ keys }: { keys: string[] }) {
  return (
    <span className="wb-keys" aria-hidden="true">
      {keys.map((key) => (
        <kbd className="wb-kbd" key={key}>
          {key}
        </kbd>
      ))}
    </span>
  );
}

function lineBar(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return "transparent";
  if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
    return "var(--wb-syn-comment)";
  }
  if (/^(import|export|const|let|var|function|class|interface|type|return|if|for|while)\b/.test(trimmed)) {
    return "var(--wb-syn-keyword)";
  }
  if (/["'`]/.test(trimmed)) return "var(--wb-syn-string)";
  if (/\b\d/.test(trimmed)) return "var(--wb-syn-num)";
  return "var(--wb-syn-punct)";
}

function Minimap({ text }: { text: string }) {
  const lines = useMemo(() => text.split("\n").slice(0, 240), [text]);
  return (
    <div className="wb-minimap" aria-hidden="true">
      {lines.map((line, i) => (
        <i
          key={i}
          style={{
            width: `${Math.min(90, 7 + Math.min(line.length, 70) * 1.15)}%`,
            background: lineBar(line),
          }}
        />
      ))}
    </div>
  );
}

export default function Workbench({ active = true }: { active?: boolean }) {
  const [root, setRoot] = useState("");
  const [tree, setTree] = useState<Record<string, WbEntry[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [openPaths, setOpenPaths] = useState<string[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [tabs, setTabs] = useState<Record<string, TabInfo>>({});
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("output");
  const [log, setLog] = useState<LogLine[]>([]);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<WbEntry[]>([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [folderInput, setFolderInput] = useState("");

  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const statesRef = useRef<Map<string, EditorState>>(new Map());
  const activePathRef = useRef<string | null>(null);
  const saveRef = useRef<() => void>(() => {});
  const dropRef = useRef<(paths: string[]) => void>(() => {});
  const searchRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const logId = useRef(0);

  function selectPath(path: string | null) {
    activePathRef.current = path;
    setActivePath(path);
  }

  function pushLog(kind: LogKind, text: string) {
    const at = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setLog((prev) => [...prev, { id: ++logId.current, at, kind, text }].slice(-MAX_LOG));
  }

  function handleDoc(path: string, text: string) {
    setTabs((prev) => {
      const tab = prev[path];
      if (!tab) return prev;
      const dirty = text !== tab.saved;
      if (tab.text === text && tab.dirty === dirty) return prev;
      return { ...prev, [path]: { ...tab, text, dirty } };
    });
  }

  function makeState(path: string, text: string): EditorState {
    return EditorState.create({
      doc: text,
      extensions: [
        basicSetup,
        EditorState.tabSize.of(2),
        indentUnit.of("  "),
        wbTheme,
        syntaxHighlighting(wbHighlight),
        languageFor(path),
        EditorView.contentAttributes.of({ spellcheck: "false" }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            statesRef.current.set(path, update.state);
            handleDoc(path, update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            setCursor({ line: line.number, col: head - line.from + 1 });
          }
        }),
      ],
    });
  }

  async function loadDir(path: string) {
    const listing = await workbench.list(path);
    setTree((prev) => ({ ...prev, [listing.path]: listing.entries }));
    return listing;
  }

  function resetTabs() {
    statesRef.current.clear();
    setTabs({});
    setOpenPaths([]);
    selectPath(null);
    setCursor({ line: 1, col: 1 });
  }

  async function changeRoot(nextPath: string) {
    const dirtyCount = openPaths.filter((p) => tabs[p]?.dirty).length;
    if (dirtyCount > 0 && !window.confirm(`Discard ${dirtyCount} unsaved file${dirtyCount === 1 ? "" : "s"}?`)) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const listing = await workbench.list(nextPath);
      setRoot(listing.path);
      setTree({ [listing.path]: listing.entries });
      setExpanded(new Set());
      setQuery("");
      setSearchResults([]);
      resetTabs();
      setLog([]);
      pushLog("ok", `Opened ${prettyPath(listing.path)}`);
      setLoading(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      pushLog("error", message);
      setLoading(false);
    }
  }

  async function openFile(path: string) {
    if (tabs[path]) {
      selectPath(path);
      return;
    }
    setError(null);
    try {
      const file = await workbench.read(path);
      const state = makeState(file.path, file.text);
      statesRef.current.set(file.path, state);
      setTabs((prev) => ({
        ...prev,
        [file.path]: {
          path: file.path,
          text: file.text,
          saved: file.text,
          dirty: false,
        },
      }));
      setOpenPaths((prev) => (prev.includes(file.path) ? prev : [...prev, file.path]));
      selectPath(file.path);
      setQuery("");
      setSearchResults([]);
      pushLog("ok", `Opened ${relativePath(file.path, root)} · ${sizeLabel(file.size)}`);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      pushLog("error", message);
    }
  }

  function closeTab(path: string) {
    if (tabs[path]?.dirty && !window.confirm(`Discard unsaved changes in ${baseName(path)}?`)) {
      return;
    }
    const idx = openPaths.indexOf(path);
    const next = openPaths.filter((p) => p !== path);
    statesRef.current.delete(path);
    setTabs((prev) => {
      const copy = { ...prev };
      delete copy[path];
      return copy;
    });
    setOpenPaths(next);
    if (activePathRef.current === path) {
      selectPath(next[Math.max(0, idx - 1)] ?? next[0] ?? null);
    }
  }

  async function saveActive() {
    const view = viewRef.current;
    const path = activePathRef.current;
    if (!view || !path || saving) return;
    const text = view.state.doc.toString();
    setSaving(true);
    try {
      const file = await workbench.write(path, text);
      setTabs((prev) => {
        const tab = prev[path];
        if (!tab) return prev;
        return {
          ...prev,
          [path]: {
            ...tab,
            saved: file.text,
            dirty: tab.text !== file.text,
          },
        };
      });
      setError(null);
      pushLog("ok", `Saved ${relativePath(path, root)} · ${sizeLabel(file.size)}`);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      pushLog("error", message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleDir(entry: WbEntry) {
    if (expanded.has(entry.path)) {
      setExpanded((prev) => {
        const next = new Set(prev);
        next.delete(entry.path);
        return next;
      });
      return;
    }
    if (!tree[entry.path]) {
      try {
        await loadDir(entry.path);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setError(message);
        pushLog("error", message);
        return;
      }
    }
    setExpanded((prev) => new Set(prev).add(entry.path));
  }

  async function pickFolder() {
    if (!isTauri()) {
      setFolderInput(root);
      setOpenDialog(true);
      return;
    }
    try {
      const picked = await workbench.pickFolder(root);
      if (picked) await changeRoot(picked);
    } catch {
      setFolderInput(root);
      setOpenDialog(true);
    }
  }

  async function handleDrop(paths: string[]) {
    const first = paths[0];
    if (!first) return;
    try {
      const listing = await workbench.list(first);
      await changeRoot(listing.path);
    } catch {
      await openFile(first);
    }
  }

  // Load the default workspace once.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!isTauri()) {
        setLoading(false);
        setError("Workbench runs inside the Typecode desktop app.");
        return;
      }
      try {
        const rootPath = await workbench.root();
        const listing = await workbench.list(rootPath);
        if (!alive) return;
        setRoot(listing.path);
        setTree({ [listing.path]: listing.entries });
        setLog([
          {
            id: ++logId.current,
            at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            kind: "ok",
            text: `Opened ${prettyPath(listing.path)}`,
          },
        ]);
        setLoading(false);
      } catch (e) {
        if (!alive) return;
        const message = e instanceof Error ? e.message : String(e);
        setError(message);
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Mount the single CodeMirror instance. Switching tabs swaps EditorState.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new EditorView({ state: createEmptyState(), parent: host });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const view = viewRef.current;
    if (!view) return;
    if (!activePath) {
      view.setState(createEmptyState());
      view.requestMeasure();
      return;
    }
    const state = statesRef.current.get(activePath);
    if (state) {
      view.setState(state);
      view.requestMeasure();
      view.focus();
    }
  }, [activePath, active]);

  // Keep the current path / save callback fresh for global shortcuts.
  useEffect(() => {
    activePathRef.current = activePath;
  }, [activePath]);
  saveRef.current = () => {
    void saveActive();
  };
  dropRef.current = (paths) => {
    void handleDrop(paths);
  };

  useEffect(() => {
    if (!active) return;
    function onKey(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setPanelCollapsed((v) => !v);
      } else if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      } else if (e.key === "Escape") {
        setOpenDialog(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  // Native file-drop, so the status-bar hint is real.
  useEffect(() => {
    if (!active || !isTauri()) return;
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        unlisten = await getCurrentWindow().onDragDropEvent((event) => {
          if (event.payload.type === "drop") dropRef.current(event.payload.paths);
        });
      } catch {
        /* drag/drop is a nicety, not a requirement */
      }
    })();
    return () => {
      unlisten?.();
    };
  }, [active]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log, panelTab]);

  // Search the whole workspace, not just folders that happen to be open in
  // the tree. Small debounce so typing does not spin the filesystem.
  useEffect(() => {
    const q = query.trim();
    if (!q || !root) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      (async () => {
        try {
          const hits = await workbench.search(root, q);
          if (alive) setSearchResults(Array.isArray(hits) ? hits : []);
        } catch {
          if (alive) setSearchResults([]);
        } finally {
          if (alive) setSearching(false);
        }
      })();
    }, 140);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, root]);

  const activeTab = activePath ? tabs[activePath] : undefined;
  const dirtyCount = openPaths.filter((p) => tabs[p]?.dirty).length;
  const problems = log.filter((line) => line.kind === "error");
  const fileState = !activeTab ? "No file open" : activeTab.dirty ? "Unsaved changes" : "Saved";

  const fileCount = useMemo(() => {
    const seen = new Set<string>();
    for (const entries of Object.values(tree)) {
      for (const entry of entries) if (!entry.isDir) seen.add(entry.path);
    }
    return seen.size;
  }, [tree]);

  function renderTree(dir: string, depth: number) {
    const entries = tree[dir];
    if (!entries) return null;
    return entries.map((entry) => {
      const isOpen = expanded.has(entry.path);
      const active = activePath === entry.path;
      return (
        <div key={entry.path}>
          <button
            type="button"
            className={`wb-row${active ? " on" : ""}`}
            style={{ paddingLeft: 8 + depth * 14 }}
            onClick={() => (entry.isDir ? void toggleDir(entry) : void openFile(entry.path))}
            aria-expanded={entry.isDir ? isOpen : undefined}
            title={relativePath(entry.path, root)}
          >
            <span className="wb-tw">{entry.isDir ? (isOpen ? "▾" : "▸") : ""}</span>
            <span className="wb-ico">
              {entry.isDir ? <FolderIcon /> : <FileTypeIcon path={entry.path} />}
            </span>
            <span className="wb-fname">{entry.name}</span>
          </button>
          {entry.isDir && isOpen ? renderTree(entry.path, depth + 1) : null}
        </div>
      );
    });
  }

  return (
    <div className="wb">
      <div className="wb-frame">
        <header className="wb-top">
          <div className="wb-crumbs">
            <span className="wb-workspace">{root ? baseName(root) : "Workbench"}</span>
            <span className="wb-rootpath">{root ? prettyPath(root) : "opening workspace…"}</span>
          </div>
          <div className="wb-actions">
            <button type="button" className="wb-btn" onClick={() => void pickFolder()}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M4 7h6l2 2h8v10H4z" />
                <path d="M12 12v5M9.5 14.5 12 12l2.5 2.5" />
              </svg>
              <span>Open folder</span>
            </button>
            <button
              type="button"
              className="wb-btn primary"
              onClick={() => void saveActive()}
              disabled={!activeTab || saving}
              title={`Save (${MOD}S)`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M5 4h11l3 3v13H5z" />
                <path d="M8 13h8M8 16h5" />
              </svg>
              <span>{saving ? "Saving…" : "Save"}</span>
              <Keycaps keys={[MOD, "S"]} />
            </button>
          </div>
        </header>

        <div className="wb-body">
          <aside className="wb-side">
            <div className="wb-search">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" />
              </svg>
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setQuery("");
                  if (e.key === "Enter" && searchResults[0]) void openFile(searchResults[0].path);
                }}
                placeholder="Search files"
                aria-label="Search files"
              />
              <Keycaps keys={[MOD, "K"]} />
            </div>

            <div className="wb-sec">
              <span>Files</span>
              <span className="wb-count">{fileCount}</span>
            </div>

            <div className="wb-tree" role="tree" aria-label="Files">
              {loading ? (
                <div className="wb-tree-note">Opening…</div>
              ) : query.trim() ? (
                searching && searchResults.length === 0 ? (
                  <div className="wb-tree-note">Searching…</div>
                ) : searchResults.length > 0 ? (
                  searchResults.map((entry) => (
                    <button
                      type="button"
                      key={entry.path}
                      className={`wb-row${activePath === entry.path ? " on" : ""}`}
                      onClick={() => void openFile(entry.path)}
                      title={relativePath(entry.path, root)}
                    >
                      <span className="wb-tw" />
                      <span className="wb-ico">
                        <FileTypeIcon path={entry.path} />
                      </span>
                      <span className="wb-fname">
                        {entry.name}
                        <span className="wb-result-path">{relativePath(entry.path, root)}</span>
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="wb-tree-note">No files match “{query.trim()}”.</div>
                )
              ) : tree[root]?.length ? (
                renderTree(root, 0)
              ) : (
                <div className="wb-tree-note">This folder is empty.</div>
              )}
            </div>

            <div className="wb-side-foot">
              <span>Local · no account</span>
              <span>typecode · workbench</span>
            </div>
          </aside>

          <section className={`wb-main${panelCollapsed ? " panel-collapsed" : ""}`}>
            <div className="wb-tabs">
              <div className="wb-tablist" role="tablist" aria-label="Open files">
                {openPaths.map((path) => {
                  const tab = tabs[path];
                  const active = path === activePath;
                  return (
                    <div
                      key={path}
                      className={`wb-tab${active ? " on" : ""}`}
                      role="tab"
                      aria-selected={active}
                      tabIndex={active ? 0 : -1}
                      onClick={() => selectPath(path)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          selectPath(path);
                        }
                      }}
                      title={prettyPath(path)}
                    >
                      <FileTypeIcon path={path} size={15} />
                      <span className="wb-tab-name">{baseName(path)}</span>
                      {tab?.dirty ? <span className="wb-tab-dirty">*</span> : null}
                      <button
                        type="button"
                        className="wb-tab-x"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeTab(path);
                        }}
                        aria-label={`Close ${baseName(path)}`}
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="wb-tab-meta">
                {dirtyCount > 0 ? (
                  <span className="wb-unsaved">
                    {dirtyCount} unsaved
                  </span>
                ) : null}
              </div>
            </div>

            <div className="wb-editor">
              <div className={`wb-code${activeTab ? "" : " empty"}`} ref={hostRef} />
              <Minimap text={activeTab?.text ?? ""} />
              {!activeTab ? (
                <div className="wb-empty">
                  <div className="wb-empty-title">Workbench</div>
                  <p>Open a file from the tree to start editing.</p>
                  {error ? <div className="wb-empty-error">{error}</div> : null}
                  <div className="wb-empty-hint">
                    <Keycaps keys={[MOD, "K"]} /> search files
                  </div>
                </div>
              ) : null}
            </div>

            <div className={`wb-panel${panelCollapsed ? " collapsed" : ""}`}>
              <div className="wb-panel-head">
                <button
                  type="button"
                  className={`wb-ptab${panelTab === "output" ? " on" : ""}`}
                  onClick={() => setPanelTab("output")}
                >
                  Output
                </button>
                <button
                  type="button"
                  className={`wb-ptab${panelTab === "problems" ? " on" : ""}`}
                  onClick={() => setPanelTab("problems")}
                >
                  Problems{problems.length > 0 ? ` ${problems.length}` : ""}
                </button>
                <span className="wb-panel-right">
                  <Keycaps keys={[MOD, "J"]} />
                </span>
                <button
                  type="button"
                  className="wb-panel-toggle"
                  onClick={() => setPanelCollapsed((v) => !v)}
                  aria-expanded={!panelCollapsed}
                  title={panelCollapsed ? "Expand panel" : "Collapse panel"}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
              </div>
              {!panelCollapsed ? (
                <div className="wb-panel-body" ref={logRef}>
                  {panelTab === "output" ? (
                    log.length > 0 ? (
                      log.map((line) => (
                        <div className={`wb-term ${line.kind}`} key={line.id}>
                          <span className="wb-prompt">›</span>
                          <span className="wb-time">{line.at}</span>
                          <span>{line.text}</span>
                        </div>
                      ))
                    ) : (
                      <div className="wb-term dim">No output yet.</div>
                    )
                  ) : problems.length > 0 ? (
                    problems.map((line) => (
                      <div className="wb-term error" key={line.id}>
                        <span className="wb-prompt">›</span>
                        <span className="wb-time">{line.at}</span>
                        <span>{line.text}</span>
                      </div>
                    ))
                  ) : (
                    <div className="wb-term dim">No problems.</div>
                  )}
                </div>
              ) : null}
            </div>

            <div className="wb-status">
              <span className={activeTab?.dirty ? "wb-status-dirty" : ""}>{fileState}</span>
              <span>{languageLabel(activePath)}</span>
              <span>UTF-8</span>
              <span className="wb-drop"><span className="wb-k">drop</span> files or folders here</span>
              <span className="wb-status-right">
                <span>{root ? baseName(root) : "local"}</span>
                <span>Ln {cursor.line}, Col {cursor.col}</span>
                <span>Spaces: 2</span>
              </span>
            </div>
          </section>
        </div>
      </div>

      {openDialog ? (
        <div className="wb-modal-backdrop" onClick={() => setOpenDialog(false)}>
          <div className="wb-modal" role="dialog" aria-modal="true" aria-label="Open folder" onClick={(e) => e.stopPropagation()}>
            <div className="wb-modal-title">Open folder</div>
            <p>Enter a folder inside your home directory.</p>
            <input
              autoFocus
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setOpenDialog(false);
                  void changeRoot(folderInput);
                }
              }}
              placeholder="~/dot"
            />
            <div className="wb-modal-actions">
              <button type="button" className="wb-btn" onClick={() => setOpenDialog(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="wb-btn primary"
                onClick={() => {
                  setOpenDialog(false);
                  void changeRoot(folderInput);
                }}
              >
                Open
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
