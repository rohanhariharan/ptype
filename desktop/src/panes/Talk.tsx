import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { builtSystem, stateContext } from "../lib/instrument";
import { projectFor, projectRecord, relTime } from "../lib/useEngine";
import { playChatDoneSound, primeChatDoneSound } from "../lib/chatSound";
import PixelMark from "../components/PixelMark";
import DiffView from "../components/DiffView";
import ProjectCard from "../components/ProjectCard";
import Mentions from "../components/Mentions";
import TypecodeSpinner from "../components/TypecodeSpinner";
import PixelPip, { type PipAction, type PipState } from "../components/PixelPip";
import PipStage from "../components/PipStage";
import AutonomyPolicyModal from "../components/AutonomyPolicy";
import { compilePolicy, policyComplete, stripAutonomy, type AutonomyPolicy, type CompiledPolicy } from "../lib/autonomy";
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
  role: "you" | "pip" | "tool" | "cue" | "stop" | "diff" | "card" | "memory" | "sources";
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

function actionForTool(tool?: string): PipAction | null {
  if (!tool) return null;
  if (tool === "web_search" || tool === "academic_search") return "web";
  if (tool === "write_file" || tool === "research_write" || tool === "memory_write" || tool === "memory_create") {
    return "write";
  }
  if (tool === "read_file" || tool === "memory_read" || tool === "list_dir" || tool === "digest") {
    return "read";
  }
  if (tool === "memory_delete" || /delete|remove|unlink/.test(tool)) return "delete";
  return null;
}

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

type Autonomy = 0 | 1 | 2;

const AUTONOMY_MODES: Array<{ id: Autonomy; name: string; desc: string }> = [
  {
    id: 0,
    name: "Agent loop",
    desc: "One turn at a time. Pip answers, files nothing extra, and stops.",
  },
  {
    id: 1,
    name: "Semi-autonomous",
    desc: "Pip chains a few steps on its own, then waits for you at a checkpoint.",
  },
  {
    id: 2,
    name: "Self prompting",
    desc: "Pip writes its own next prompt and starts again, until the project is finished or every task is done.",
  },
];

const ROBOT = [
  "....#....",
  "..#####..",
  ".#.....#.",
  ".#.#.#.#.",
  ".#.....#.",
  ".#######.",
  "..#...#..",
];

function RobotMark() {
  return (
    <svg viewBox="0 0 9 7" width="17" height="14" shapeRendering="crispEdges" aria-hidden="true">
      {ROBOT.map((row, y) =>
        [...row].map((cell, x) =>
          cell === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="currentColor" /> : null,
        ),
      )}
    </svg>
  );
}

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
  if (!n) return "0";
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
  systemPrompt = "",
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
  systemPrompt?: string;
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
  const [autonomyOpen, setAutonomyOpen] = useState(false);
  const [autonomy, setAutonomy] = useState<Autonomy>(() => {
    const saved = Number(localStorage.getItem("typecode.autonomy"));
    return saved === 1 || saved === 2 ? saved : 0;
  });
  const [autonomySource, setAutonomySource] = useState<"hard" | "small">(() =>
    localStorage.getItem("typecode.autonomySource") === "small" ? "small" : "hard",
  );
  const [policy, setPolicy] = useState<AutonomyPolicy | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("typecode.policy") || "null");
      return saved && typeof saved === "object" && typeof saved.scope === "string" ? saved : null;
    } catch {
      return null;
    }
  });
  const [policyOpen, setPolicyOpen] = useState(false);
  const [streaming, setStreaming] = useState<null | "hard" | "small">(null);
  const streamTimer = useRef<number | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyMode, setReplyMode] = useState<ReplyMode>(() => {
    const saved = localStorage.getItem("typecode.replyMode");
    return saved === "code" || saved === "plan" || saved === "explain" || saved === "research" ? saved : "talk";
  });
  const [researchKind, setResearchKind] = useState<ResearchKind>(() => {
    const saved = localStorage.getItem("typecode.researchKind");
    return saved === "academic" || saved === "answer" || saved === "sources" ? saved : "academic";
  });
  const [academicOnly, setAcademicOnly] = useState(() => localStorage.getItem("typecode.academicOnly") !== "false");
  const [researchPath, setResearchPath] = useState(() => localStorage.getItem("typecode.researchPath") ?? "");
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
  const autonomyMenu = useRef<HTMLDivElement>(null);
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
  const system = useMemo(() => builtSystem(systemPrompt), [systemPrompt]);
  const compiledPolicy = useMemo(() => (policy ? compilePolicy(policy) : null), [policy]);
  const autonomySystem = autonomy > 0 && compiledPolicy ? compiledPolicy.system : "";
  const fullSystem = autonomySystem ? `${system}\n\n${autonomySystem}` : system;

  // Refs the loop reads after a turn, when the closure's state is stale.
  const autonomyRef = useRef(autonomy);
  const policyRef = useRef(policy);
  const sourceRef = useRef(autonomySource);
  const stateRef = useRef(state);
  const snapshotRef = useRef(engine.snapshot);
  const questionsRef = useRef(questions);
  const busyRef = useRef(busy);
  const failuresRef = useRef<string[]>([]);
  const replyRef = useRef("");
  const autoSteps = useRef(0);
  const lastFailures = useRef("");
  const writerAbort = useRef<AbortController | null>(null);
  const loopTimer = useRef<number | null>(null);
  const streamResolve = useRef<((ok: boolean) => void) | null>(null);
  const sendRef = useRef<(prompt?: string, auto?: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    autonomyRef.current = autonomy;
  }, [autonomy]);
  useEffect(() => {
    policyRef.current = policy;
  }, [policy]);
  useEffect(() => {
    sourceRef.current = autonomySource;
  }, [autonomySource]);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    snapshotRef.current = engine.snapshot;
  }, [engine.snapshot]);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  useEffect(() => {
    sendRef.current = send;
  });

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
    localStorage.setItem("typecode.replyMode", replyMode);
  }, [replyMode]);

  useEffect(() => {
    localStorage.setItem("typecode.researchKind", researchKind);
  }, [researchKind]);

  useEffect(() => {
    localStorage.setItem("typecode.academicOnly", String(academicOnly));
  }, [academicOnly]);

  useEffect(() => {
    localStorage.setItem("typecode.researchPath", researchPath);
  }, [researchPath]);

  useEffect(() => {
    localStorage.setItem("typecode.autonomy", String(autonomy));
    localStorage.setItem("typecode.autonomySource", autonomySource);
  }, [autonomy, autonomySource]);

  useEffect(
    () => () => {
      if (streamTimer.current) window.clearTimeout(streamTimer.current);
      if (loopTimer.current) window.clearTimeout(loopTimer.current);
      writerAbort.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!autonomyOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!autonomyMenu.current?.contains(e.target as Node)) setAutonomyOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAutonomyOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [autonomyOpen]);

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
    window.addEventListener("typecode:talk", onTalk);
    return () => window.removeEventListener("typecode:talk", onTalk);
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

  function cancelStream() {
    if (streamTimer.current) window.clearTimeout(streamTimer.current);
    streamTimer.current = null;
    writerAbort.current?.abort();
    writerAbort.current = null;
    streamResolve.current?.(false);
    streamResolve.current = null;
    setStreaming(null);
  }

  function openTasks(): string[] {
    return (snapshotRef.current?.projects ?? [])
      .flatMap((p) => p.todos)
      .filter((t) => t.state !== "done")
      .map((t) => t.title)
      .slice(0, 8);
  }

  /** Type a fixed prompt into the box. No cursor: the caret belongs to the
   *  smaller model, which writes live. */
  function typePrompt(text: string, source: "hard" | "small"): Promise<boolean> {
    return new Promise((resolve) => {
      cancelStream();
      streamResolve.current = resolve;
      setStreaming(source);
      setInput("");
      if (source === "small") requestAnimationFrame(() => composer.current?.focus());
      else composer.current?.blur();

      let i = 0;
      const tick = () => {
        i = Math.min(text.length, i + 2);
        setInput(text.slice(0, i));
        if (i < text.length) {
          streamTimer.current = window.setTimeout(tick, 20);
        } else {
          streamTimer.current = null;
          setStreaming(null);
          streamResolve.current = null;
          resolve(true);
        }
      };
      streamTimer.current = window.setTimeout(tick, 320);
    });
  }

  /** The fixed prompt for the next turn, steered by what actually failed. */
  function hardNextPrompt(compiled: CompiledPolicy, failures: string[]): string {
    const cont = compiled.scenarios.find((s) => s.id === "continue")?.prompt ?? "";
    const err = compiled.scenarios.find((s) => s.id === "error")?.prompt ?? "";
    const parts = [failures.length ? err : cont];
    if (failures.length) {
      parts.push("What is failing right now:\n" + failures.map((f) => `- ${f}`).join("\n"));
    }
    const tasks = openTasks();
    if (tasks.length) parts.push("Open tasks:\n" + tasks.map((t) => `- ${t}`).join("\n"));
    const last = replyRef.current.trim();
    if (last) parts.push("The last turn ended with:\n" + last.slice(0, 700));
    parts.push("Do the work, run the checks, and stop only at the completion condition or a checkpoint.");
    return parts.join("\n\n");
  }

  /** The smaller model writes the next prompt, live into the box. */
  async function streamWriter(compiled: CompiledPolicy, failures: string[]): Promise<string | null> {
    const controller = new AbortController();
    writerAbort.current = controller;
    setStreaming("small");
    setInput("");
    requestAnimationFrame(() => composer.current?.focus());

    const situation =
      `Project state:\n${stateRef.current}\n\n` +
      `Problems from the last turn:\n${failures.length ? failures.map((f) => `- ${f}`).join("\n") : "none"}\n\n` +
      `Last turn:\n${replyRef.current.trim().slice(0, 1500) || "none"}\n\n` +
      "Write the next prompt for the agent now.";

    let text = "";
    try {
      await api.streamChat([{ role: "user", content: situation }], {
        system: compiled.writer,
        numPredict: 260,
        onToken: (token) => {
          text += token;
          setInput(text);
        },
        signal: controller.signal,
      });
      return text.trim();
    } catch {
      return null;
    } finally {
      if (writerAbort.current === controller) writerAbort.current = null;
      setStreaming(null);
    }
  }

  function finishLoop(text: string) {
    setTurns((cur) => [...cur, { role: "cue", text }]);
    autoSteps.current = 0;
    lastFailures.current = "";
  }

  async function runNextTurn(level: Autonomy, compiled: CompiledPolicy) {
    if (level < 1) return;
    const failures = failuresRef.current;

    if (sourceRef.current === "small") {
      const written = await streamWriter(compiled, failures);
      if (!written) {
        const fallback = hardNextPrompt(compiled, failures);
        const ok = await typePrompt(fallback, "hard");
        if (ok && level === 2) await sendRef.current(fallback, true);
        return;
      }
      if (/project complete/i.test(written)) {
        finishLoop("autonomous run complete.");
        return;
      }
      if (level === 2) await sendRef.current(written, true);
      return;
    }

    const text = hardNextPrompt(compiled, failures);
    const ok = await typePrompt(text, "hard");
    if (ok && level === 2) await sendRef.current(text, true);
  }

  /** Decide whether the loop continues, and start the next prompt. */
  function scheduleNext() {
    const level = autonomyRef.current;
    const current = policyRef.current;
    if (busyRef.current || level < 1 || !current) return;
    // A turn that used no tool was conversation, not work; do not turn it into
    // a loop. Completion turns are handled by the marker before this check.
    if (!pipWorked.current) return;
    const compiled = compilePolicy(current);

    if (policyComplete(replyRef.current)) {
      finishLoop("autonomous run complete.");
      return;
    }

    const todos = (snapshotRef.current?.projects ?? []).flatMap((p) => p.todos);
    if (current.complete !== "product" && todos.length > 0 && todos.every((t) => t.state === "done")) {
      if (current.complete === "tasks" || failuresRef.current.length === 0) {
        finishLoop("every task is done.");
        return;
      }
    }

    if (autoSteps.current >= 8) {
      finishLoop("autonomous run paused after 8 steps.");
      return;
    }

    const signature = failuresRef.current.join(" | ");
    if (signature && signature === lastFailures.current) {
      finishLoop("stopped: the same failure repeated.");
      return;
    }
    lastFailures.current = signature;
    autoSteps.current += 1;

    if (loopTimer.current) window.clearTimeout(loopTimer.current);
    loopTimer.current = window.setTimeout(() => {
      loopTimer.current = null;
      void runNextTurn(level, compiled);
    }, 400);
  }

  function chooseAutonomy(level: Autonomy) {
    if (loopTimer.current) window.clearTimeout(loopTimer.current);
    loopTimer.current = null;
    cancelStream();
    autoSteps.current = 0;
    lastFailures.current = "";
    setAutonomy(level);
  }

  async function send(prompt?: string, auto = false) {
    const raw = (prompt ?? input).trim();
    if (!raw || busy || (!auto && streaming)) return;
    if (!auto) {
      if (loopTimer.current) window.clearTimeout(loopTimer.current);
      loopTimer.current = null;
      autoSteps.current = 0;
      lastFailures.current = "";
    }
    cancelStream();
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

    failuresRef.current = [];
    replyRef.current = "";
    questionsRef.current = null;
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
        system: fullSystem + "\n\n" + state,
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
          replyRef.current += tok;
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
          if (/failed|not ok|blocked/i.test(a.label)) failuresRef.current.push(a.label);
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
      setTurns((cur) =>
        cur.map((t) => {
          if (t.role === "tool" && t.running) return { ...t, running: false };
          if (t.role === "pip") return { ...t, text: stripAutonomy(t.text) };
          return t;
        }),
      );
      engine.refresh();
      if (completed && !stopped.current && !abort.current?.signal.aborted) {
        setPipBurst(pipWorked.current);
        setMood("done");
        playChatDoneSound();
        window.dispatchEvent(new CustomEvent("typecode:chat-finished"));
        if (!questionsRef.current && autonomyRef.current > 0 && policyRef.current) {
          window.setTimeout(scheduleNext, 500);
        }
      }
    }
  }

  /** Stop this turn for real: abort the fetch (the server aborts the model call
   *  and any run Pip started) and leave a visible mark in the conversation. */
  function stopTurn() {
    if (!busy) return;
    if (loopTimer.current) window.clearTimeout(loopTimer.current);
    loopTimer.current = null;
    cancelStream();
    autoSteps.current = 0;
    if (!stopped.current) {
      stopped.current = true;
      setStatus("stopped");
      setTurns((cur) => [...cur, { role: "stop", text: "stopped" }]);
    }
    abort.current?.abort();
    engine.refresh();
  }

  const escapeAt = useRef(0);

  // Escape twice in quick succession stops the running turn.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !busy) {
        if (e.key === "Escape") escapeAt.current = 0;
        return;
      }
      const now = Date.now();
      if (now - escapeAt.current < 450) {
        escapeAt.current = 0;
        stopTurn();
      } else {
        escapeAt.current = now;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // stopTurn reads the current busy/stoppers; re-register when busy flips.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  const pipState: PipState = !engine.online
    ? "offline"
    : busy
      ? status === "thinking"
        ? "thinking"
        : "working"
      : pipMood;
  const runningTool = [...turns].reverse().find((t) => t.role === "tool" && t.running)?.tool;
  const pipAction = pipState === "working" ? actionForTool(runningTool) : null;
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
  const turnChars = turns.reduce((n, t) => n + t.text.length, 0);
  // Four characters per token, with 1,200 characters of tools and protocol
  // overhead carried by the system part of the prompt.
  const systemTokens = Math.ceil((fullSystem.length + 1200) / 4);
  const stateTokens = Math.ceil(state.length / 4);
  const chatTokens = Math.ceil((threadChars + turnChars) / 4);
  const contextUsed = systemTokens + stateTokens + chatTokens;
  const contextActualPct = contextLimit ? Math.min(100, (contextUsed / contextLimit) * 100) : 0;
  const contextRemaining = Math.max(0, contextLimit - contextUsed);
  // A floor on the used arc keeps the three parts legible when the context is
  // nearly empty (the dial is small, and most chats sit under one percent of
  // a 512k window). The popover prints the true percentage.
  const usedArc = Math.max(12, contextActualPct);
  const usedShare = contextUsed || 1;
  const sysArc = usedArc * (systemTokens / usedShare);
  const stateArc = usedArc * (stateTokens / usedShare);
  const chatArc = usedArc * (chatTokens / usedShare);
  const ctxRing = `conic-gradient(
    var(--ink) 0 ${sysArc}%,
    var(--ctx-2) ${sysArc}% ${sysArc + stateArc}%,
    var(--ctx-3) ${sysArc + stateArc}% ${usedArc}%,
    var(--hair) ${usedArc}% 100%
  )`;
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
            <span className="ctx-ring" style={{ background: ctxRing }} />
            <span className="ctx-value">{fmtCtx(contextUsed)}</span>
          </button>

          {contextOpen ? (
            <div className="ctx-popover panel" role="dialog" aria-label="Context usage">
              <div className="ctx-pop-head">
                <span>Context</span>
                <strong>{contextActualPct.toFixed(contextActualPct < 10 ? 1 : 0)}%</strong>
              </div>
              <div className="ctx-bar">
                <i className="seg-1" style={{ width: `${sysArc}%` }} />
                <i className="seg-2" style={{ width: `${stateArc}%` }} />
                <i className="seg-3" style={{ width: `${chatArc}%` }} />
              </div>
              <div className="ctx-legend">
                <div>
                  <i className="seg-1" />
                  <span>system</span>
                  <b>{fmtCtx(systemTokens)}</b>
                </div>
                <div>
                  <i className="seg-2" />
                  <span>projects</span>
                  <b>{fmtCtx(stateTokens)}</b>
                </div>
                <div>
                  <i className="seg-3" />
                  <span>chat</span>
                  <b>{fmtCtx(chatTokens)}</b>
                </div>
                <div>
                  <i className="seg-track" />
                  <span>left</span>
                  <b>{fmtCtx(contextRemaining)}</b>
                </div>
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
            <PixelPip state={pipState} size={133} />
            <h2 className="chat-empty-title">Ask Pip</h2>
            <p className="muted">Ask about your projects, or tell Pip what to make.</p>
          </div>
        ) : (
          turns.map((t, i) => {
            if (t.role === "cue") return <div key={i} className="cue-line">✦ {t.text}</div>;
            if (t.role === "stop")
              return (
                <div key={i} className="stop-rule" role="separator" aria-label="stopped">
                  <span>{t.text}</span>
                </div>
              );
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
                    {t.running ? <TypecodeSpinner size={11} /> : null}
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
              {busy ? <TypecodeSpinner size={16} /> : null}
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
        {policyOpen ? (
          <AutonomyPolicyModal
            initial={policy}
            onClose={() => setPolicyOpen(false)}
            onSave={(next) => {
              setPolicy(next);
              localStorage.setItem("typecode.policy", JSON.stringify(next));
              setPolicyOpen(false);
              if (next.prompt === "small") setAutonomySource("small");
              else if (next.prompt === "fixed") setAutonomySource("hard");
              setAutonomyOpen(true);
            }}
          />
        ) : null}

        <div
          className={`composer-float${questions ? " is-hidden" : ""}${autonomy > 0 ? " autonomous" : ""}${streaming ? " streaming" : ""}`}
        >
          {autonomy > 0 ? (
            <span className="composer-badge">
              <RobotMark />
              Autonomous
            </span>
          ) : null}
          <PipStage state={pipState} celebrate={pipBurst} enabled={showPip} action={pipAction} />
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

          <div className="composer-input">
          <textarea
            ref={composer}
            className={`${autonomy > 0 ? "autonomous-input" : ""}${streaming ? " streaming-input" : ""}`}
            value={input}
            disabled={busy}
            rows={1}
            placeholder={busy ? "Pip is working…" : "Ask Pip — / commands, @ pips"}
            onChange={(e) => {
              if (streaming) cancelStream();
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
          {streaming ? (
            <div className="composer-stream" aria-hidden="true">
              {input}
              {streaming === "small" ? <span className="stream-cursor" /> : null}
            </div>
          ) : null}
          </div>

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

            <div className="mode-wrap" ref={autonomyMenu}>
              <button
                className={`mode-chip autonomy-chip${autonomyOpen ? " open" : ""}`}
                onClick={() => setAutonomyOpen((v) => !v)}
                title={`Agent autonomy: ${AUTONOMY_MODES[autonomy].name}`}
                aria-haspopup="dialog"
                aria-expanded={autonomyOpen}
                aria-label={`Agent autonomy: ${AUTONOMY_MODES[autonomy].name}`}
              >
                <RobotMark />
              </button>

              {autonomyOpen ? (
                <div className="mode-popover panel autonomy-pop" role="dialog" aria-label="Agent autonomy">
                  <div className="auto-head">
                    <span className="auto-kicker">Agent autonomy</span>
                    <span className="auto-level">{autonomy + 1} / 3</span>
                  </div>

                  <div className="auto-bar" role="group" aria-label="Autonomy level">
                    {AUTONOMY_MODES.map((m) => (
                      <button
                        key={m.id}
                        className={`auto-seg${autonomy >= m.id ? " on" : ""}`}
                        onClick={() => chooseAutonomy(m.id)}
                        aria-label={m.name}
                        title={m.name}
                      >
                        {Array.from({ length: 6 }, (_, i) => (
                          <i key={i} className={autonomy >= m.id ? "on" : ""} />
                        ))}
                      </button>
                    ))}
                  </div>

                  <div className="auto-list" role="radiogroup" aria-label="Autonomy mode">
                    {AUTONOMY_MODES.map((m) => (
                      <button
                        key={m.id}
                        className={`auto-row${autonomy === m.id ? " on" : ""}`}
                        role="radio"
                        aria-checked={autonomy === m.id}
                        onClick={() => chooseAutonomy(m.id)}
                      >
                        <i className="auto-dot" />
                        {m.name}
                      </button>
                    ))}
                  </div>

                  <p className="auto-desc">{AUTONOMY_MODES[autonomy].desc}</p>

                  {autonomy > 0 && !policy ? (
                    <div className="auto-policy">
                      <p>This feature requires setting up a Policy.</p>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setAutonomyOpen(false);
                          setPolicyOpen(true);
                        }}
                      >
                        Set up Autonomous Policy
                      </button>
                    </div>
                  ) : null}

                  {autonomy > 0 && policy ? (
                    <div className="auto-source">
                      {autonomy === 2 ? (
                        <>
                          <span className="auto-source-label">Self prompts written by</span>
                          <div className="auto-source-opts">
                            <button
                              className={autonomySource === "hard" ? "on" : ""}
                              onClick={() => setAutonomySource("hard")}
                            >
                              Hard coded
                            </button>
                            <button
                              className={autonomySource === "small" ? "on" : ""}
                              onClick={() => setAutonomySource("small")}
                            >
                              Small model
                            </button>
                          </div>
                          <p className="auto-source-note">
                            {autonomySource === "hard"
                              ? "A fixed next prompt each time."
                              : "A smaller agent reads the state and writes the next prompt."}
                          </p>
                        </>
                      ) : null}
                      <button
                        className="auto-policy-link"
                        onClick={() => {
                          setAutonomyOpen(false);
                          setPolicyOpen(true);
                        }}
                      >
                        <span>Policy</span>
                        <b>{compiledPolicy?.summary.find((row) => row.label === "Complete")?.value}</b>
                        <span className="auto-policy-edit">change</span>
                      </button>
                    </div>
                  ) : null}

                  <p className="auto-note">
                    Prompts keep going until the project is finished or every task is done.
                  </p>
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
                className={`send-round${autonomy > 0 ? " autonomous" : ""}`}
                onClick={() => void send()}
                disabled={!input.trim() || !!streaming}
                title="Send"
                aria-label="Send"
              >
                {autonomy > 0 ? (
                  <RobotMark />
                ) : (
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 19V5M5 12l7-7 7 7" />
                  </svg>
                )}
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
