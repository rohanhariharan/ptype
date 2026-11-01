import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { stateContext, talkSystem } from "../lib/instrument";
import { projectFor, projectRecord, relTime } from "../lib/useEngine";
import { playChatDoneSound, primeChatDoneSound } from "../lib/chatSound";
import PixelMark from "../components/PixelMark";
import DiffView from "../components/DiffView";
import ProjectCard from "../components/ProjectCard";
import Mentions from "../components/Mentions";
import MotifSpinner from "../components/MotifSpinner";
import PixelPip, { type PipState } from "../components/PixelPip";
import PipStage from "../components/PipStage";
import ActionIcon from "../components/ActionIcon";
import Markdown from "../components/Markdown";
import AskIsland from "../components/AskIsland";
import RunDetail from "../components/RunDetail";
import MemoryPapers from "../components/MemoryPapers";
import RagSources from "../components/RagSources";
import type {
  AskQuestion,
  LspServerStatus,
  McpServerStatus,
  MemoryEntry,
  Pip as PipModel,
  ProjectCard as ProjectCardData,
  RagResult,
  ResearchConfig,
  ResearchKind,
  Section,
  Thread as ThreadModel,
} from "../lib/types";

interface Turn {
  role: "you" | "pip" | "tool" | "cue" | "diff" | "card" | "memory" | "sources";
  text: string;
  tool?: string;
  running?: boolean;
  id?: number;
  path?: string;
  before?: string;
  after?: string;
  card?: ProjectCardData;
  memories?: MemoryEntry[];
  sources?: RagResult[];
}

const TOOL_STATUS: Record<string, string> = {
  plan: "planning",
  run_task: "working",
  create_request: "filing a request",
  create_project: "creating a project",
  digest: "reading the standup",
  list_dir: "reading a directory",
  read_file: "reading a file",
  write_file: "writing a file",
  run: "running a command",
  search_workspace: "searching the workspace",
  web_search: "searching the web",
  academic_search: "searching academic sources",
  research_write: "writing the research report",
  depute: "deputing a pip",
  mention: "handing off",
};

type ReplyMode = "talk" | "code" | "plan" | "explain" | "research";

const REPLY_MODES: Array<{ id: ReplyMode; label: string; hint: string }> = [
  { id: "talk", label: "Talk", hint: "Conversation, answers and light actions." },
  { id: "code", label: "Code", hint: "Code, files, diffs and checks." },
  { id: "plan", label: "Plan", hint: "Break work into requests; don't run." },
  { id: "explain", label: "Explain", hint: "Read and explain; don't change." },
  { id: "research", label: "Research", hint: "Deep research; writes one .md with sources." },
];

const RESEARCH_KINDS: Array<{ id: ResearchKind; label: string; hint: string }> = [
  { id: "academic", label: "Academic sources", hint: "Papers only" },
  { id: "answer", label: "Answer a problem", hint: "Evidence-backed" },
  { id: "sources", label: "Gather sources", hint: "Annotated list" },
];

const COMMANDS: Array<{ cmd: string; hint: string }> = [
  { cmd: "/run", hint: "run the next task" },
  { cmd: "/bg", hint: "run this in the background" },
  { cmd: "/inbox", hint: "open the requests inbox" },
  { cmd: "/review", hint: "review recent run results" },
  { cmd: "/control", hint: "open run control / the kill switch" },
  { cmd: "/pause", hint: "pause all new work" },
  { cmd: "/resume", hint: "resume work" },
  { cmd: "/stop", hint: "stop every running task, job and agent" },
  { cmd: "/status", hint: "what is pending or running" },
  { cmd: "/digest", hint: "daily standup: changed, blocked, needs review" },
  { cmd: "/rag", hint: "search project files and cite them" },
  { cmd: "/memory", hint: "search what Pip remembers" },
  { cmd: "/remember", hint: "save a memory" },
  { cmd: "/open", hint: "reveal a result path in Finder" },
  { cmd: "/agents", hint: "open the pip roster" },
  { cmd: "/model", hint: "show the active model and context" },
  { cmd: "/plan", hint: "plan a goal into steps" },
  { cmd: "/research", hint: "deep research → one .md report" },
  { cmd: "/new", hint: "create a project" },
  { cmd: "/show", hint: "show your projects" },
  { cmd: "/help", hint: "what Pip can do" },
  { cmd: "/clear", hint: "clear the conversation" },
];

/** Turn a slash command into the ask Pip actually gets. */
function expandCommand(s: string): { clear?: boolean; prompt: string } {
  const m = /^\/(\w+)\s*([\s\S]*)$/.exec(s.trim());
  if (!m) return { prompt: s };
  const name = m[1].toLowerCase();
  const rest = m[2].trim();
  switch (name) {
    case "clear":
      return { clear: true, prompt: "" };
    case "run":
      return { prompt: rest || "run the next task" };
    case "plan":
      return { prompt: rest ? `plan: ${rest}` : "plan the next steps" };
    case "new":
      return { prompt: `create a project: ${rest}` };
    case "show":
      return { prompt: "show me my projects" };
    case "digest":
      return {
        prompt: `Give me a short standup using the digest tool: what changed recently, what is open or running, and what needs my review. Then talk me through it in a few sentences — do not just show a project card.${rest ? ` Focus on: ${rest}.` : ""}`,
      };
    case "rag":
      return {
        prompt: rest
          ? `Search the project workspace for “${rest}”, then answer using the passages and cite the sources.`
          : "Search the project workspace and tell me what is relevant.",
      };
    case "help":
      return { prompt: "what can you do?" };
    default:
      return { prompt: s };
  }
}

interface PaletteItem {
  label: string;
  hint: string;
  insert: string;
}
interface Palette {
  kind: "slash" | "mention";
  items: PaletteItem[];
  index: number;
}

function newConversation() {
  const at = new Date();
  return {
    id: `conv-${at.getTime().toString(36)}`,
    title: `Pip chat · ${at.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`,
  };
}

/** Compact token label for the context dial (512k, 1.2m). */
function fmtCtx(n: number): string {
  if (!n) return "ctx";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}m`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

export default function Talk({
  engine,
  onOpenSection,
  onOpenProject,
  onOpenControl,
  onChooseModel,
  draft,
  autoSend,
  onDraftUsed,
  showPip = true,
}: {
  engine: EngineState;
  onOpenSection?: (section: Section) => void;
  onOpenProject?: (projectId: string) => void;
  onOpenControl?: () => void;
  onChooseModel?: () => void;
  draft?: string;
  autoSend?: boolean;
  onDraftUsed?: () => void;
  showPip?: boolean;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pipMood, setPipMood] = useState<"idle" | "done" | "error">("idle");
  const [pipBurst, setPipBurst] = useState(false);
  const pipMoodTimer = useRef<number | null>(null);
  const pipWorked = useRef(false);

  function setMood(next: "done" | "error") {
    setPipMood(next);
    if (pipMoodTimer.current) window.clearTimeout(pipMoodTimer.current);
    pipMoodTimer.current = window.setTimeout(() => setPipMood("idle"), 2600);
  }
  const [status, setStatus] = useState("thinking");
  const [thoughts, setThoughts] = useState("");
  const [showThoughts, setShowThoughts] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [automode, setAutomode] = useState(() => localStorage.getItem("ptype.automode") === "1");
  const [thinking, setThinking] = useState(() => {
    const n = Number(localStorage.getItem("ptype.thinking"));
    return Number.isFinite(n) ? Math.max(0, Math.min(4, Math.round(n))) : 1;
  });
  const [pips, setPips] = useState<PipModel[]>([]);
  const [palette, setPalette] = useState<Palette | null>(null);
  const [view, setView] = useState<string>("pip"); // "pip" or a thread's todo_id
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyMode, setReplyMode] = useState<ReplyMode>(() => {
    const saved = localStorage.getItem("motif.replyMode");
    return saved === "code" || saved === "plan" || saved === "explain" || saved === "research" ? saved : "talk";
  });
  const [researchKind, setResearchKind] = useState<ResearchKind>(() => {
    const saved = localStorage.getItem("motif.researchKind");
    return saved === "academic" || saved === "answer" || saved === "sources" ? saved : "academic";
  });
  const [academicOnly, setAcademicOnly] = useState(() => localStorage.getItem("motif.academicOnly") !== "false");
  const [researchPath, setResearchPath] = useState(() => localStorage.getItem("motif.researchPath") ?? "");
  const [contextOpen, setContextOpen] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const [lspServers, setLspServers] = useState<LspServerStatus[]>([]);
  const [lspWorkspace, setLspWorkspace] = useState("");
  const [mcpServers, setMcpServers] = useState<McpServerStatus[]>([]);
  const [sideBusy, setSideBusy] = useState(false);
  const [sideErr, setSideErr] = useState<string | null>(null);
  const [questions, setQuestions] = useState<{ id: string; questions: AskQuestion[] } | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [qAnswers, setQAnswers] = useState<Record<string, string>>({});
  const [qDraft, setQDraft] = useState("");
  const [qBusy, setQBusy] = useState(false);
  const [qErr, setQErr] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const chatMenu = useRef<HTMLDivElement>(null);
  const modeMenu = useRef<HTMLDivElement>(null);
  const replyMenu = useRef<HTMLDivElement>(null);
  const contextMenu = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const stopRef = useRef<() => void>(() => {});
  const stopped = useRef(false);
  const autoSent = useRef(false);
  const sourcesRef = useRef<RagResult[]>([]);
  const pipId = useRef<number | null>(null); // id of the bubble we stream prose into
  const seq = useRef(0);
  // Memories Pip writes are anchored to this chat, so they can be linked back.
  const conversation = useRef(newConversation());

  const state = useMemo(() => stateContext(engine.snapshot), [engine.snapshot]);

  // The chat strip: the live Pip chat first, then every run, newest first.
  const threads = useMemo(() => {
    const list = engine.snapshot?.threads ?? [];
    return [...list].sort((a, b) => (b.messages.at(-1)?.ts ?? 0) - (a.messages.at(-1)?.ts ?? 0));
  }, [engine.snapshot]);
  const thread = view === "pip" ? null : threads.find((t) => t.todo_id === view) ?? null;

  const openTodos = useMemo(() => {
    const rows: Array<{ id: string; title: string; state: string; projectId: string; projectTitle: string; owner?: string }> = [];
    for (const p of engine.snapshot?.projects ?? []) {
      for (const t of p.todos) {
        if (t.state === "done") continue;
        rows.push({
          id: t.id,
          title: t.title,
          state: t.state,
          projectId: p.id,
          projectTitle: p.title,
          owner: t.owner,
        });
      }
    }
    return rows;
  }, [engine.snapshot]);
  const activeMcps = useMemo(() => mcpServers.filter((s) => s.enabled), [mcpServers]);
  const installedLsps = useMemo(() => lspServers.filter((s) => s.installed).length, [lspServers]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, status]);

  // Create/resume the audio context on the first real gesture, so the finish
  // chime can still play when the turn ends much later (including auto-sends).
  useEffect(() => {
    const prime = () => primeChatDoneSound();
    window.addEventListener("pointerdown", prime, { once: true });
    window.addEventListener("keydown", prime, { once: true });
    return () => {
      window.removeEventListener("pointerdown", prime);
      window.removeEventListener("keydown", prime);
    };
  }, []);

  // The draft grows with the person's text, up to half the window, then scrolls
  // inside the field instead of pushing the transcript off the screen.
  useEffect(() => {
    const el = composer.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [input]);

  // The chat switcher is a quiet header menu now; close it on an outside click.
  useEffect(() => {
    if (!threadsOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!chatMenu.current?.contains(e.target as Node)) setThreadsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setThreadsOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [threadsOpen]);

  useEffect(() => {
    if (!modeOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!modeMenu.current?.contains(e.target as Node)) setModeOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModeOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [modeOpen]);

  useEffect(() => {
    localStorage.setItem("motif.replyMode", replyMode);
  }, [replyMode]);

  useEffect(() => {
    localStorage.setItem("motif.researchKind", researchKind);
  }, [researchKind]);

  useEffect(() => {
    localStorage.setItem("motif.academicOnly", String(academicOnly));
  }, [academicOnly]);

  useEffect(() => {
    localStorage.setItem("motif.researchPath", researchPath);
  }, [researchPath]);

  useEffect(() => {
    if (!replyOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!replyMenu.current?.contains(e.target as Node)) setReplyOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReplyOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [replyOpen]);

  useEffect(() => {
    stopRef.current = stopTurn;
  });

  useEffect(() => {
    const onTalk = (e: Event) => {
      const detail = (e as CustomEvent).detail as { action?: string; value?: unknown };
      if (!detail?.action) return;
      if (detail.action === "clear") {
        if (questions) cancelQuestions();
        else clearConversation();
      } else if (detail.action === "focus") {
        window.setTimeout(() => composer.current?.focus(), 0);
      } else if (detail.action === "stop") {
        stopRef.current();
      } else if (detail.action === "mode") {
        const value = String(detail.value);
        if (value === "talk" || value === "code" || value === "plan" || value === "explain" || value === "research") setReplyMode(value);
      } else if (detail.action === "thinking") {
        const n = Number(detail.value);
        if (Number.isFinite(n)) setThinking(Math.max(0, Math.min(4, Math.round(n))));
      } else if (detail.action === "automode") {
        setAutomode(!!detail.value);
      }
    };
    window.addEventListener("motif:talk", onTalk);
    return () => window.removeEventListener("motif:talk", onTalk);
  }, [questions]);

  useEffect(() => {
    if (!contextOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!contextMenu.current?.contains(e.target as Node)) setContextOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setContextOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [contextOpen]);

  async function loadSide() {
    if (!engine.online) return;
    setSideBusy(true);
    setSideErr(null);
    try {
      const [lsp, mcp] = await Promise.all([api.lspServers(), api.mcps()]);
      setLspServers(lsp.servers);
      setLspWorkspace(lsp.workspace);
      setMcpServers(mcp.servers);
    } catch (e) {
      setSideErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSideBusy(false);
    }
  }

  useEffect(() => {
    if (!sideOpen) return;
    void loadSide();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSideOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideOpen, engine.online]);

  // A prompt handed over from another surface lands in the composer, ready to
  // send. It is consumed immediately so navigating back to Talk is quiet.
  useEffect(() => {
    if (!draft) return;
    setPalette(null);
    setView("pip");
    if (autoSend) {
      if (autoSent.current) return;
      autoSent.current = true;
      void send(draft);
      onDraftUsed?.();
      return;
    }
    onDraftUsed?.();
    setInput(draft);
    const t = window.setTimeout(() => composer.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [draft, autoSend, onDraftUsed]);
  useEffect(() => {
    localStorage.setItem("ptype.automode", automode ? "1" : "0");
  }, [automode]);
  useEffect(() => {
    localStorage.setItem("ptype.thinking", String(thinking));
  }, [thinking]);
  // Fetch pips once the engine is actually up (Talk mounts before it boots),
  // and re-fetch so newly hatched pips show up in the @ palette.
  useEffect(() => {
    if (!engine.online) return;
    void api.pips().then(setPips).catch(() => {});
  }, [engine.online]);
  // Rebuild the palette when the pip list arrives/changes.
  useEffect(() => {
    setPalette(palettesFor(input));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pips]);

  /** The floating palette: slash commands at the start, @mentions anywhere. */
  function palettesFor(value: string): Palette | null {
    const slash = /^\/(\w*)$/.exec(value);
    if (slash) {
      const q = slash[1].toLowerCase();
      const items = COMMANDS.filter((c) => c.cmd.slice(1).startsWith(q)).map((c) => ({ label: c.cmd, hint: c.hint, insert: `${c.cmd} ` }));
      return items.length ? { kind: "slash", items, index: 0 } : null;
    }
    const at = /(^|\s)@([\w-]*)$/.exec(value);
    if (at) {
      const q = at[2].toLowerCase();
      const items = pips
        .filter((p) => p.name.toLowerCase().includes(q))
        .map((p) => ({ label: `@${p.name}`, hint: p.job || "pip", insert: `@${p.name} ` }));
      return items.length ? { kind: "mention", items, index: 0 } : null;
    }
    return null;
  }

  function acceptPalette(item: PaletteItem) {
    if (palette?.kind === "slash") setInput(item.insert);
    else setInput((v) => v.replace(/@[\w-]*$/, item.insert));
    setPalette(null);
  }

  async function send(prompt?: string) {
    const raw = (prompt ?? input).trim();
    if (!raw || busy) return;
    setModeOpen(false);
    setContextOpen(false);
    setThreadsOpen(false);

    // Local commands never need a model turn: they open a surface or use the
    // engine directly. Unknown slash commands fall through to Pip.
    const local = /^\/(\w+)(?:\s+([\s\S]*))?$/.exec(raw);
    if (local) {
      const name = local[1].toLowerCase();
      const rest = (local[2] ?? "").trim();
      const reset = () => {
        setInput("");
        setPalette(null);
        setErr(null);
        setView("pip");
      };
      const cue = (text: string) => {
        reset();
        setTurns((cur) => [...cur, { role: "you", text: raw }, { role: "cue", text }]);
      };
      try {
        switch (name) {
          case "inbox":
            cue("opened Requests — the inbox");
            onOpenSection?.("requests");
            return;
          case "review":
            cue("opened Requests — review the latest run");
            onOpenSection?.("requests");
            return;
          case "agents":
            cue("opened Pips");
            onOpenSection?.("pips");
            return;
          case "control":
            cue("opened run control");
            onOpenControl?.();
            return;
          case "pause": {
            await api.pauseAll();
            engine.refresh();
            cue("paused all work — new runs are blocked");
            return;
          }
          case "resume": {
            await api.resumeAll();
            engine.refresh();
            cue("resumed work");
            return;
          }
          case "stop": {
            const r = await api.stopAll();
            engine.refresh();
            cue(`stopped ${r.stoppedRuns} run${r.stoppedRuns === 1 ? "" : "s"}, ${r.stoppedJobs} job${r.stoppedJobs === 1 ? "" : "s"}, ${r.stoppedAgents} agent${r.stoppedAgents === 1 ? "" : "s"}`);
            return;
          }
          case "research": {
            setReplyMode("research");
            if (rest) {
              setInput(rest);
              setPalette(null);
              setErr(null);
              setTurns((cur) => [...cur, { role: "cue", text: "Research mode — set the focus and report path above the composer, then send." }]);
              return;
            }
            cue("Research mode — choose a focus and report path above the composer, then ask your question.");
            return;
          }
          case "status": {
            const c = await api.control();
            const pending = (engine.snapshot?.projects ?? []).flatMap((p) => p.todos).filter((t) => t.state !== "done").length;
            const jobs = (engine.snapshot?.jobs ?? []).filter((j) => j.status === "running" || j.status === "queued").length;
            cue(`status: ${pending} pending · ${c.activeRuns} runs · ${jobs} jobs · ${c.activeAgents} agents · ${c.paused ? "paused" : "live"}`);
            return;
          }
          case "model": {
            const model = engine.models?.provider.model ?? engine.config?.model ?? "no model";
            const ctx = engine.models?.contextLength ?? engine.config?.contextLength;
            cue(`${model}${ctx ? ` · ${ctx.toLocaleString()} token context` : ""}`);
            return;
          }
          case "open": {
            if (!rest) {
              setErr("usage: /open <file-or-folder-path>");
              return;
            }
            await api.revealPath(rest);
            cue(`revealed ${rest} in Finder`);
            return;
          }
          case "remember": {
            if (!rest) {
              setErr("usage: /remember <what to remember>");
              return;
            }
            const m = await api.memoryWrite(rest, "global");
            reset();
            setTurns((cur) => [
              ...cur,
              { role: "you", text: raw },
              { role: "memory", text: "remembered", memories: [m.memory] },
            ]);
            return;
          }
          case "memory": {
            const r = await api.memoryList(rest);
            if (!r.memories.length) {
              cue(rest ? `no memories match “${rest}”` : "nothing in memory yet");
              return;
            }
            reset();
            setTurns((cur) => [
              ...cur,
              { role: "you", text: raw },
              { role: "memory", text: rest ? `memory · ${rest}` : "memory", memories: r.memories },
            ]);
            return;
          }
          default:
            break;
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
        return;
      }
    }

    // /bg — hand the whole thing to the engine as a background chat.
    const bg = /^\/bg\b\s*([\s\S]*)$/.exec(raw);
    if (bg) {
      const p = bg[1].trim();
      setInput("");
      setPalette(null);
      setErr(null);
      if (!p) {
        setErr("usage: /bg <what to do>");
        return;
      }
      try {
        await api.startJob(p);
        setTurns((cur) => [
          ...cur,
          { role: "you", text: `/bg ${p}` },
          { role: "cue", text: "started a background chat — watch it in Background" },
        ]);
        engine.refresh();
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    const { clear, prompt: q } = expandCommand(raw);
    setInput("");
    setPalette(null);
    setErr(null);
    setView("pip");
    if (clear) {
      setTurns([]);
      conversation.current = newConversation();
      return;
    }
    if (!q) return;

    const hist = turns
      .filter((t) => t.role === "you" || t.role === "pip")
      .map((t) => ({ role: t.role === "you" ? "user" : "assistant", content: t.text }));

    setTurns((cur) => [...cur, { role: "you", text: q }]);
    setBusy(true);
    setQuestions(null);
    setQErr(null);
    setStatus("thinking");
    pipWorked.current = false;
    setThoughts("");
    setShowThoughts(false);
    stopped.current = false;
    sourcesRef.current = [];
    pipId.current = null;
    abort.current = new AbortController();
    primeChatDoneSound();
    let completed = false;

    try {
      await api.streamTools([...hist, { role: "user", content: q }], {
        system: talkSystem + "\n\n" + state,
        automode,
        thinking,
        mode: replyMode,
        research: researchConfig(),
        conversation: conversation.current,
        onStatus: (s) => setStatus(s),
        onThink: (t) => setThoughts((cur) => cur + t),
        onQuestion: (q) => {
          setQuestions(q);
          setQIndex(0);
          setQAnswers({});
          setQDraft("");
          setQErr(null);
        },
        onCard: (c) => {
          pipWorked.current = true;
          setTurns((cur) => [...cur, { role: "card", text: c.title, card: c }]);
        },
        onDiff: (d) => {
          pipWorked.current = true;
          setTurns((cur) => {
            // The agent often rewrites the same file across steps — keep one diff
            // per path (updated in place) instead of stacking ever-smaller ones.
            const i = cur.findIndex((t) => t.role === "diff" && t.path === d.path);
            if (i >= 0) {
              const copy = [...cur];
              copy[i] = { ...copy[i], before: d.before, after: d.after };
              return copy;
            }
            return [...cur, { role: "diff", text: d.path, path: d.path, before: d.before, after: d.after }];
          });
        },
        onToken: (tok) => {
          if (pipId.current == null) pipId.current = ++seq.current;
          const id = pipId.current;
          setTurns((cur) => {
            const copy = [...cur];
            const i = copy.findIndex((t) => t.id === id);
            if (i >= 0) copy[i] = { ...copy[i], text: copy[i].text + tok };
            else copy.push({ role: "pip", text: tok, id });
            return copy;
          });
        },
        onStopped: () => {
          // The server stopped at a tool boundary (for example a stopped run).
          if (stopped.current) return;
          stopped.current = true;
          setStatus("stopped");
          setTurns((cur) => [...cur, { role: "cue", text: "stopped" }]);
        },
        onAction: (a) => {
          // RAG results stay quiet until the answer is finished; then they land
          // as citations underneath it.
          if (a.sources?.length) {
            const seen = new Set(sourcesRef.current.map((source) => source.chunkId));
            sourcesRef.current = [...sourcesRef.current, ...a.sources.filter((source) => !seen.has(source.chunkId))];
          }
          // A memory is not a tool line — it lands as a spread of paper files.
          if (a.name === "memory_create" && a.memory) {
            const created = a.memory;
            setStatus("writing a memory");
            setTurns((cur) => {
              const copy = [...cur];
              const last = copy[copy.length - 1];
              if (last?.role === "memory") {
                copy[copy.length - 1] = {
                  ...last,
                  memories: [...(last.memories ?? []), created],
                };
                return copy;
              }
              return [...copy, { role: "memory", text: a.label, memories: [created] }];
            });
            return;
          }
          pipWorked.current = true;
          const running = /starting/i.test(a.label);
          setStatus(TOOL_STATUS[a.name ?? ""] ?? "working");
          setTurns((cur) => {
            const copy = [...cur];
            for (let i = copy.length - 1; i >= 0; i--) {
              if (copy[i].role === "tool" && copy[i].running) {
                copy[i] = { ...copy[i], running: false };
                break;
              }
            }
            copy.push({ role: "tool", text: a.label, tool: a.name, running });
            return copy;
          });
        },
        signal: abort.current.signal,
      });
      if (sourcesRef.current.length && !stopped.current) {
        setTurns((cur) => [...cur, { role: "sources", text: "", sources: [...sourcesRef.current] }]);
      }
      completed = true;
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setErr(e instanceof Error ? e.message : String(e));
        setMood("error");
      }
    } finally {
      setBusy(false);
      setTurns((cur) => cur.map((t) => (t.role === "tool" && t.running ? { ...t, running: false } : t)));
      engine.refresh();
      if (completed && !stopped.current && !abort.current?.signal.aborted) {
        setPipBurst(pipWorked.current);
        setMood("done");
        playChatDoneSound();
        window.dispatchEvent(new CustomEvent("motif:chat-finished"));
      }
    }
  }

  /** Stop this turn for real: abort the fetch (the server aborts the model call
   *  and any run Pip started) and leave a visible mark in the conversation. */
  function stopTurn() {
    if (!busy) return;
    if (!stopped.current) {
      stopped.current = true;
      setStatus("stopped");
      setTurns((cur) => [...cur, { role: "cue", text: "stopped this turn" }]);
    }
    abort.current?.abort();
    engine.refresh();
  }

  const pipState: PipState = !engine.online
    ? "offline"
    : busy
      ? status === "thinking"
        ? "thinking"
        : "working"
      : pipMood;
  const last = turns[turns.length - 1];
  const showThinking = busy && !questions && !(last?.role === "pip" && last.text.trim()) && !(last?.role === "tool" && last.running);
  const activeModel = engine.models?.provider.model ?? engine.config?.model ?? "";
  const providerKind = engine.models?.provider.kind ?? engine.config?.kind ?? "ollama";
  const thinkingLevels =
    providerKind === "anthropic"
      ? ["1k", "2k", "4k", "8k", "16k"]
      : providerKind === "openai"
        ? ["Minimal", "Low", "Medium", "High", "Max"]
        : ["Low", "Medium", "High", "Deep", "Max"];
  const thinkingLabel = thinkingLevels[thinking] ?? thinkingLevels[0];
  const thinkingHint =
    providerKind === "anthropic"
      ? "Anthropic extended thinking budget. Higher levels spend more tokens before answering."
      : providerKind === "openai"
        ? "OpenAI reasoning effort. Higher levels let the model reason longer before answering."
        : "Injected into the local model's system prompt before each turn.";
  const contextLimit =
    engine.models?.contextLength ||
    engine.config?.contextLength ||
    (providerKind === "anthropic" ? 200_000 : providerKind === "openai" ? 128_000 : 32_000);
  const threadChars = thread?.messages.reduce((n, m) => n + m.text.length, 0) ?? 0;
  const contextUsed = Math.ceil((state.length + threadChars + turns.reduce((n, t) => n + t.text.length, 0) + 1200) / 4);
  const contextPct = contextLimit ? Math.min(100, Math.max(4, (contextUsed / contextLimit) * 100)) : 0;
  const contextActualPct = contextLimit ? Math.min(100, (contextUsed / contextLimit) * 100) : 0;
  const contextRemaining = Math.max(0, contextLimit - contextUsed);
  const conversationTitle = view === "pip" ? "Pip" : thread?.title ?? "Pip";

  function selectView(next: string) {
    setView(next);
    setThreadsOpen(false);
    setModeOpen(false);
    setReplyOpen(false);
    setContextOpen(false);
  }

  function clearConversation() {
    setTurns([]);
    setErr(null);
    setInput("");
    setPalette(null);
    conversation.current = newConversation();
    setThreadsOpen(false);
    setModeOpen(false);
    setContextOpen(false);
    setView("pip");
  }

  function toggleReply() {
    setReplyOpen((v) => !v);
    setModeOpen(false);
    setContextOpen(false);
    setThreadsOpen(false);
  }

  function chooseMode(mode: ReplyMode) {
    setReplyMode(mode);
    setReplyOpen(false);
  }

  function chooseResearchKind(kind: ResearchKind) {
    setResearchKind(kind);
    if (kind === "academic") setAcademicOnly(true);
  }

  /** Research settings travel only with Research turns. */
  function researchConfig(): ResearchConfig | undefined {
    if (replyMode !== "research") return undefined;
    const path = researchPath.trim();
    return {
      kind: researchKind,
      academicOnly: researchKind === "academic" ? true : academicOnly,
      outputPath: path || undefined,
    };
  }

  function toggleThreads() {
    setThreadsOpen((v) => !v);
    setModeOpen(false);
    setReplyOpen(false);
    setContextOpen(false);
  }

  function toggleMode() {
    setModeOpen((v) => !v);
    setReplyOpen(false);
    setContextOpen(false);
    setThreadsOpen(false);
  }

  function toggleContext() {
    setContextOpen((v) => !v);
    setModeOpen(false);
    setReplyOpen(false);
    setThreadsOpen(false);
  }

  function startCommands() {
    if (busy) return;
    setModeOpen(false);
    setReplyOpen(false);
    setContextOpen(false);
    setView("pip");
    setInput("/");
    setPalette(palettesFor("/"));
    window.setTimeout(() => composer.current?.focus(), 0);
  }

  const projectName = (id: string) => engine.snapshot?.projects.find((p) => p.id === id)?.title;
  function openProject(id: string) {
    if (onOpenProject) onOpenProject(id);
    else onOpenSection?.("requests");
  }
  function openConversation(memory: MemoryEntry) {
    const linked = threads.find((t) => t.todo_id === memory.conversation_id);
    setView(linked ? linked.todo_id : "pip");
  }

  async function nextQuestion() {
    if (!questions) return;
    const q = questions.questions[qIndex];
    if (!q) return;
    const value = (q.options.length ? qAnswers[q.id] ?? "" : qDraft).trim();
    if (!value) return;
    const next = { ...qAnswers, [q.id]: value };
    setQAnswers(next);
    setQErr(null);
    if (qIndex < questions.questions.length - 1) {
      setQIndex(qIndex + 1);
      setQDraft("");
      return;
    }
    setQBusy(true);
    try {
      await api.answerQuestions(questions.id, next);
      setQuestions(null);
      setQIndex(0);
      setQAnswers({});
      setQDraft("");
    } catch (e) {
      setQErr(e instanceof Error ? e.message : String(e));
    } finally {
      setQBusy(false);
    }
  }

  function backQuestion() {
    if (!questions || qIndex === 0) return;
    const prev = qIndex - 1;
    const q = questions.questions[prev];
    const saved = q ? qAnswers[q.id] ?? "" : "";
    setQIndex(prev);
    setQDraft(q && (q.options.length === 0 || (!!saved && !q.options.includes(saved))) ? saved : "");
    setQErr(null);
  }

  function cancelQuestions() {
    setQuestions(null);
    setQIndex(0);
    setQAnswers({});
    setQDraft("");
    setQErr(null);
    setQBusy(false);
    stopTurn();
  }

  return (
    <div className={`chat${sideOpen ? " side-open" : ""}`}>
      <header className="talk-head">
        <div className="talk-head-right">
        <div className="talk-head-left" ref={chatMenu}>
          <button
            className="talk-conv"
            onClick={toggleThreads}
            aria-haspopup="menu"
            aria-expanded={threadsOpen}
            title="Chats"
          >
            <PixelMark className="talk-conv-mark" />
            <span className="talk-conv-title">{conversationTitle}</span>
            <span className={`talk-conv-chev${threadsOpen ? " open" : ""}`}>
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
          </button>

          {threadsOpen ? (
            <div className="talk-chat-menu panel" role="menu" aria-label="Chats">
              <div className="talk-menu-head">chats</div>
              <button
                className={`talk-menu-item${view === "pip" ? " on" : ""}`}
                role="menuitem"
                onClick={() => selectView("pip")}
              >
                <span className="grow">Pip</span>
                <span className="talk-menu-meta">chat</span>
              </button>
              {threads.map((t) => (
                <button
                  key={t.todo_id}
                  className={`talk-menu-item${view === t.todo_id ? " on" : ""}`}
                  role="menuitem"
                  onClick={() => selectView(t.todo_id)}
                  title={t.title}
                >
                  <span className="grow">{t.title}</span>
                  <span className="talk-menu-meta">{t.messages.length ? relTime(t.messages.at(-1)?.ts ?? 0) : ""}</span>
                </button>
              ))}
              <div className="talk-menu-sep" />
              <button className="talk-menu-item" role="menuitem" onClick={clearConversation}>
                <span className="talk-menu-clear">✕</span>
                <span className="grow">Clear conversation</span>
              </button>
            </div>
          ) : null}
        </div>

        <div className="ctx-wrap" ref={contextMenu}>
          <button
            className={`ctx-dial${contextOpen ? " open" : ""}`}
            onClick={toggleContext}
            title={contextLimit ? `~${fmtCtx(contextUsed)} of ${fmtCtx(contextLimit)} context used` : "Context usage"}
            aria-haspopup="dialog"
            aria-expanded={contextOpen}
            aria-label="Context usage"
          >
            <span className="ctx-ring" style={{ background: `conic-gradient(var(--r4) ${contextPct}%, var(--hair) 0)` }} />
            <span className="ctx-value">{fmtCtx(contextUsed)}</span>
          </button>

          {contextOpen ? (
            <div className="ctx-popover panel" role="dialog" aria-label="Context usage">
              <div className="ctx-pop-head">
                <span>Context</span>
                <strong>{contextActualPct.toFixed(contextActualPct < 10 ? 1 : 0)}%</strong>
              </div>
              <div className="ctx-bar">
                <i style={{ width: `${Math.max(1, contextActualPct)}%` }} />
              </div>
              <div className="ctx-stats">
                <div><span>used</span><b>~{fmtCtx(contextUsed)}</b></div>
                <div><span>limit</span><b>{fmtCtx(contextLimit)}</b></div>
                <div><span>left</span><b>{fmtCtx(contextRemaining)}</b></div>
              </div>
              <p className="ctx-note">Estimated from this chat and the live project state.</p>
              <div className="ctx-actions">
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    setContextOpen(false);
                    onChooseModel?.();
                  }}
                >
                  Model…
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    clearConversation();
                    setContextOpen(false);
                  }}
                >
                  Clear chat
                </button>
              </div>
            </div>
          ) : null}
        </div>
        <button
          className={`talk-side-toggle${sideOpen ? " on" : ""}`}
          onClick={() => setSideOpen((v) => !v)}
          title="Workspace context"
          aria-label="Toggle workspace context sidebar"
          aria-expanded={sideOpen}
          aria-controls="talk-sidebar"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
            <path d="M9 4.5v15" />
          </svg>
        </button>
        </div>
      </header>

      {sideOpen ? (
        <aside className="talk-side" id="talk-sidebar" aria-label="Workspace context">
          <div className="talk-side-head">
            <div>
              <span className="talk-side-kicker">workspace</span>
              <h2>Context</h2>
            </div>
            <div className="talk-side-head-actions">
              <button className="talk-side-refresh" onClick={() => void loadSide()} disabled={sideBusy} title="Refresh">
                {sideBusy ? "…" : "↻"}
              </button>
              <button className="talk-side-close" onClick={() => setSideOpen(false)} title="Close sidebar" aria-label="Close sidebar">
                ×
              </button>
            </div>
          </div>

          <div className="talk-side-scroll">
            {sideErr ? <div className="talk-side-error">{sideErr}</div> : null}

            <section className="talk-side-section">
              <div className="talk-side-label">
                <span>Language servers</span>
                <span>{installedLsps}/{lspServers.length || 0}</span>
              </div>
              {lspServers.length ? (
                lspServers.map((s) => (
                  <div className="talk-side-item" key={s.command}>
                    <div className="talk-side-item-body">
                      <b title={s.command}>{s.command}</b>
                      <span title={s.extensions.map((e) => `.${e}`).join(" ")}>
                        {s.extensions.slice(0, 5).map((e) => `.${e}`).join(" ")}
                        {s.extensions.length > 5 ? ` +${s.extensions.length - 5}` : ""}
                      </span>
                    </div>
                    <em className={s.installed ? "on" : ""}>{s.installed ? "ready" : "missing"}</em>
                  </div>
                ))
              ) : (
                <p className="talk-side-empty">{sideBusy ? "checking…" : "No language servers configured."}</p>
              )}
              {lspWorkspace ? <p className="talk-side-path" title={lspWorkspace}>{lspWorkspace}</p> : null}
            </section>

            <section className="talk-side-section">
              <div className="talk-side-label">
                <span>Active MCPs</span>
                <span>{activeMcps.length}</span>
              </div>
              {activeMcps.length ? (
                activeMcps.map((s) => (
                  <div className="talk-side-item" key={s.name}>
                    <div className="talk-side-item-body">
                      <b title={s.name}>{s.name}</b>
                      <span>{s.transport} · {s.toolCount} tool{s.toolCount === 1 ? "" : "s"}</span>
                    </div>
                    <em className={s.connected ? "on" : ""}>{s.connected ? "live" : "off"}</em>
                  </div>
                ))
              ) : (
                <p className="talk-side-empty">No active MCP servers.</p>
              )}
            </section>

            <section className="talk-side-section">
              <div className="talk-side-label">
                <span>Todo</span>
                <span>{openTodos.length}</span>
              </div>
              {openTodos.length ? (
                openTodos.map((t) => (
                  <button className="talk-side-todo" key={t.id} onClick={() => { setSideOpen(false); openProject(t.projectId); }}>
                    <span className="talk-side-item-body">
                      <b>{t.title}</b>
                      <span>{t.projectTitle}{t.owner ? ` · ${t.owner}` : ""}</span>
                    </span>
                    <em>{t.state}</em>
                  </button>
                ))
              ) : (
                <p className="talk-side-empty">No open todos.</p>
              )}
            </section>
          </div>
        </aside>
      ) : null}

      <div className={`chat-scroll${!thread && turns.length === 0 ? " empty-chat" : ""}`} ref={scroller}>
        <div className="chat-column">
        {thread ? (
          <ThreadView
            thread={thread}
            projectId={projectFor(engine.snapshot, thread.todo_id)}
            projectTitle={projectRecord(engine.snapshot, thread.todo_id)?.title}
          />
        ) : turns.length === 0 ? (
          <div className="chat-empty">
            <PixelPip state={pipState} size={132} />
            <h2 className="chat-empty-title">Ask Pip</h2>
            <p className="muted">Ask about your projects, or tell Pip what to make.</p>
          </div>
        ) : (
          turns.map((t, i) => {
            if (t.role === "cue") return <div key={i} className="cue-line">✦ {t.text}</div>;
            if (t.role === "sources") return <RagSources key={i} sources={t.sources ?? []} />;
            if (t.role === "diff") return <DiffView key={i} path={t.path ?? t.text} before={t.before ?? ""} after={t.after ?? ""} />;
            if (t.role === "card" && t.card) return <ProjectCard key={i} card={t.card} />;
            if (t.role === "memory")
              return (
                <MemoryPapers
                  key={i}
                  memories={t.memories ?? []}
                  projectName={projectName}
                  onOpenProject={openProject}
                  onOpenConversation={openConversation}
                />
              );
            if (t.role === "tool")
              return (
                <div key={i} className="action-line">
                  <ActionIcon tool={t.tool} />
                  <span className="txt">
                    {t.text}
                    {t.running ? <MotifSpinner size={11} /> : null}
                  </span>
                </div>
              );
            const streaming = t.role === "pip" && busy && i === turns.length - 1;
            return (
              <div key={i} className={`turn ${t.role}`}>
                <div className="body">
                  <div className="bubble">
                    {t.role === "pip" ? <Markdown text={t.text} /> : <Mentions text={t.text} />}
                    {streaming ? <span className="blink">▍</span> : null}
                  </div>
                  {t.role === "pip" && t.text.trim() && !streaming ? <CopyBtn text={t.text} /> : null}
                </div>
              </div>
            );
          })
        )}

        {!questions && (showThinking || thoughts) ? (
          <div className={`thinking ${showThoughts ? "open" : ""}`}>
            <button className="ghost-toggle" onClick={() => setShowThoughts((v) => !v)} disabled={!thoughts}>
              {busy ? <MotifSpinner size={16} /> : null}
              <span className={`lbl ${busy ? "live" : ""}`}>{busy ? `${status}…` : "thoughts"}</span>
              {thoughts ? <span className="chev">{showThoughts ? "▾" : "▸"}</span> : null}
            </button>
            {showThoughts && thoughts ? <pre className="ghost">{thoughts}</pre> : null}
          </div>
        ) : null}

        {err ? <div className="panel pad err-panel">{err}</div> : null}
        </div>
      </div>

      <div className="composer-wrap">
        {questions ? (
          <AskIsland
            set={questions}
            index={qIndex}
            answers={qAnswers}
            draft={qDraft}
            busy={qBusy}
            error={qErr}
            onDraft={setQDraft}
            onChoose={(value) => {
              const q = questions.questions[qIndex];
              if (q) setQAnswers((current) => ({ ...current, [q.id]: value }));
            }}
            onBack={backQuestion}
            onNext={nextQuestion}
            onCancel={cancelQuestions}
          />
        ) : null}
        <div className={`composer-float${questions ? " is-hidden" : ""}`}>
          <PipStage state={pipState} celebrate={pipBurst} enabled={showPip} />
          {palette ? (
            <div className="palette">
              {palette.items.map((it, i) => (
                <button
                  key={it.label}
                  className={`pal ${i === palette.index ? "sel" : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    acceptPalette(it);
                  }}
                  onMouseEnter={() => setPalette((p) => (p ? { ...p, index: i } : p))}
                >
                  <span className="pk">{it.label}</span>
                  <span className="ph">{it.hint}</span>
                </button>
              ))}
            </div>
          ) : null}

          {replyMode === "research" ? (
            <div className="research-strip">
              <div className="research-strip-row">
                <span className="research-strip-label">Research</span>
                <div className="research-kinds" role="group" aria-label="Research focus">
                  {RESEARCH_KINDS.map((kind) => (
                    <button
                      key={kind.id}
                      className={`research-kind${researchKind === kind.id ? " on" : ""}`}
                      onClick={() => chooseResearchKind(kind.id)}
                      title={kind.hint}
                      disabled={busy}
                    >
                      {kind.label}
                    </button>
                  ))}
                </div>
                {researchKind === "academic" ? (
                  <span className="research-locked" title="Academic sources always filters to scholarly sources">
                    scholarly only
                  </span>
                ) : (
                  <label className="research-only" title="Filter the report's sources to scholarly sources">
                    <input
                      type="checkbox"
                      checked={academicOnly}
                      onChange={(e) => setAcademicOnly(e.target.checked)}
                      disabled={busy}
                    />
                    academic only
                  </label>
                )}
              </div>
              <div className="research-strip-row">
                <input
                  className="research-path"
                  value={researchPath}
                  onChange={(e) => setResearchPath(e.target.value)}
                  placeholder="Report path (optional) — ~/ptype/research/…"
                  disabled={busy}
                  aria-label="Research report path"
                />
                <span className="research-strip-hint">one .md · every source</span>
              </div>
            </div>
          ) : null}

          <textarea
            ref={composer}
            value={input}
            disabled={busy}
            rows={1}
            placeholder={busy ? "Pip is working…" : "Ask Pip — / commands, @ pips"}
            onChange={(e) => {
              const v = e.target.value;
              setInput(v);
              setPalette(palettesFor(v));
              // Keep the @ list fresh while a mention is being typed.
              if (/(^|\s)@[\w-]*$/.test(v)) void api.pips().then(setPips).catch(() => {});
            }}
            onKeyDown={(e) => {
              if (palette) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setPalette((p) => (p ? { ...p, index: (p.index + 1) % p.items.length } : p));
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setPalette((p) => (p ? { ...p, index: (p.index - 1 + p.items.length) % p.items.length } : p));
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  acceptPalette(palette.items[palette.index]);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setPalette(null);
                  return;
                }
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />

          <div className="composer-row">
            <button
              className="composer-tool"
              onClick={startCommands}
              disabled={busy}
              title="Commands (/)"
              aria-label="Open commands"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>

            <button
              className="model-chip"
              onClick={onChooseModel}
              title={activeModel || "Choose a model"}
            >
              <span className="model-name">{activeModel || "no model"}</span>
            </button>

            <div className="mode-wrap" ref={replyMenu}>
              <button
                className={`mode-chip${replyOpen ? " open" : ""}`}
                onClick={toggleReply}
                title="Reply mode"
                aria-haspopup="dialog"
                aria-expanded={replyOpen}
              >
                {REPLY_MODES.find((m) => m.id === replyMode)?.label ?? "Talk"}
                <span className="mode-chip-level">▾</span>
              </button>
              {replyOpen ? (
                <div className="mode-popover panel reply-pop" role="dialog" aria-label="Reply mode">
                  <div className="reply-pop-head">Reply mode</div>
                  {REPLY_MODES.map((m) => (
                    <button
                      key={m.id}
                      className={`reply-opt${replyMode === m.id ? " on" : ""}`}
                      onClick={() => chooseMode(m.id)}
                    >
                      <span className="reply-opt-main">
                        <b>{m.label}</b>
                        <span>{m.hint}</span>
                      </span>
                      {replyMode === m.id ? <span className="reply-check">✓</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="mode-wrap" ref={modeMenu}>
              <button
                className={`mode-chip${modeOpen ? " open" : ""}`}
                onClick={toggleMode}
                title="Thinking and automode"
                aria-haspopup="dialog"
                aria-expanded={modeOpen}
              >
                Thinking
                <span className="mode-chip-level">{thinkingLabel}</span>
              </button>

              {modeOpen ? (
                <div className="mode-popover panel" role="dialog" aria-label="Thinking and automode">
                  <div className="mode-pop-head">
                    <span>Thinking</span>
                    <strong>{thinkingLabel}</strong>
                  </div>
                  <p className="mode-pop-desc">{thinkingHint}</p>
                  <input
                    className="thinking-range"
                    type="range"
                    min={0}
                    max={4}
                    step={1}
                    value={thinking}
                    onChange={(e) => setThinking(Number(e.target.value))}
                    aria-label="Thinking level"
                  />
                  <div className="thinking-ticks">
                    {thinkingLevels.map((level, i) => (
                      <span key={level} className={i === thinking ? "on" : ""}>{level}</span>
                    ))}
                  </div>
                  <div className="mode-pop-rule" />
                  <button
                    className={`mode-auto-row${automode ? " on" : ""}`}
                    onClick={() => setAutomode((v) => !v)}
                  >
                    <span>Automode</span>
                    <b>{automode ? "on" : "off"}</b>
                  </button>
                </div>
              ) : null}
            </div>

            <span className="spacer" />
            {busy ? (
              <button className="send-round stop" onClick={stopTurn} title="Stop this turn" aria-label="Stop">
                <span className="stop-square" />
              </button>
            ) : (
              <button
                className="send-round"
                onClick={() => void send()}
                disabled={!input.trim()}
                title="Send"
                aria-label="Send"
              >
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A run, opened from the chat strip: what it built, then the conversation. */
function ThreadView({ thread, projectId, projectTitle }: { thread: ThreadModel; projectId: string; projectTitle?: string }) {
  const last = thread.messages.at(-1)?.ts ?? 0;
  return (
    <div className="thread stack">
      <div className="toolbar">
        <span className="spacer" style={{ flex: 1 }} />
        <span className="faint" style={{ fontSize: 12 }}>{relTime(last)}</span>
      </div>
      <RunDetail projectId={projectId} projectTitle={projectTitle} todoId={thread.todo_id} />
      <div className="hr" />
      {thread.messages.map((m, i) => (
        <div className={`turn ${m.role === "agent" ? "pip" : "you"}`} key={i}>
          <div className="body">
            <div className="bubble">
              {m.role === "agent" ? <Markdown text={m.text} /> : <Mentions text={m.text} />}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={`copy-btn${done ? " done" : ""}`}
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        }
      }}
      title="Copy message"
    >
      {done ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
      )}
      {done ? "copied" : "copy"}
    </button>
  );
}
