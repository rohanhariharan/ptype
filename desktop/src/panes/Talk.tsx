import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import {
  Add01Icon,
  ArrowUp01Icon,
  ArrowUp02Icon,
  Copy01Icon,
  Folder01Icon,
  BubbleChatIcon,
  ChatGptIcon,
  ClaudeIcon,
  CodeIcon,
  CpuIcon,
  DeepseekIcon,
  GitForkIcon,
  GoogleGeminiIcon,
  MistralIcon,
  PencilEdit01Icon,
  TelescopeIcon,
  Refresh01Icon,
  SidebarLeft01Icon,
  Tick02Icon,
  UndoIcon,
} from "@hugeicons/core-free-icons";
import { api } from "../lib/api";
import { isTauri, workbench } from "../lib/workbench";
import type { EngineState } from "../lib/useEngine";
import { builtSystem, stateContext } from "../lib/instrument";
import { projectFor, projectRecord, relTime } from "../lib/useEngine";
import { playChatDoneSound, primeChatDoneSound } from "../lib/chatSound";
import DiffView from "../components/DiffView";
import Icon from "../components/Icon";
import ChatsModal from "../components/ChatsModal";
import IntegrationIcon from "../components/IntegrationIcon";
import ProjectCard from "../components/ProjectCard";
import Mentions from "../components/Mentions";
import PixelPip, { type PipAction, type PipState } from "../components/PixelPip";
import PipStage from "../components/PipStage";
import AutonomyPolicyModal from "../components/AutonomyPolicy";
import { compilePolicy, policyComplete, stripAutonomy, type AutonomyPolicy, type CompiledPolicy } from "../lib/autonomy";
import Markdown from "../components/Markdown";
import WorkLog from "../components/WorkLog";
import AskIsland from "../components/AskIsland";
import AgentDot from "../components/AgentDot";
import PermissionCard from "../components/PermissionCard";
import RunDetail from "../components/RunDetail";
import MemoryPapers from "../components/MemoryPapers";
import RagSources from "../components/RagSources";
import type {
  AskQuestion,
  ChatSummary,
  LspServerStatus,
  McpServerStatus,
  GitCommit,
  MemoryEntry,
  PermissionAsk,
  SubagentView,
  TurnUsage,
  ProjectCard as ProjectCardData,
  RagResult,
  ResearchConfig,
  ResearchKind,
  Section,
  Thread as ThreadModel,
} from "../lib/types";

interface Turn {
  role: "you" | "pip" | "tool" | "note" | "cue" | "stop" | "diff" | "card" | "memory" | "sources" | "integrations";
  text: string;
  tool?: string;
  running?: boolean;
  result?: string;
  ts?: number;
  endedAt?: number;
  id?: number;
  path?: string;
  before?: string;
  after?: string;
  beforeExists?: boolean;
  reverted?: boolean;
  usage?: TurnUsage;
  card?: ProjectCardData;
  memories?: MemoryEntry[];
  sources?: RagResult[];
  integrations?: Array<{ kind: string; name: string }>;
}

/** What the answer cost, how fast it came out, and how long it took. */
function UsageLine({ usage }: { usage: TurnUsage }) {
  const parts = [
    // Two or more calls means these are totals for the turn, not one prompt.
    ...(usage.calls && usage.calls > 1 ? [`${usage.calls} calls`] : []),
    `${usage.prompt.toLocaleString()} in`,
    `${usage.completion.toLocaleString()} out`,
  ];
  if (typeof usage.cost === "number") {
    parts.push(usage.cost <= 0 ? "free" : `$${usage.cost < 0.01 ? usage.cost.toFixed(4) : usage.cost.toFixed(2)}`);
  }
  if (typeof usage.ms === "number" && usage.ms > 0 && usage.completion > 0) {
    parts.push(`${Math.round(usage.completion / (usage.ms / 1000))} tok/s`);
    parts.push(`${(usage.ms / 1000).toFixed(1)}s`);
  }
  if (typeof usage.total === "number" && typeof usage.ms === "number" && usage.total - usage.ms > 900) {
    parts.push(`${(usage.total / 1000).toFixed(1)}s total`);
  }
  return (
    <span className="turn-usage" title="Tokens, speed, and how long the model spent generating">
      {parts.join(" · ")}
    </span>
  );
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

type IconType = Parameters<typeof Icon>[0]["icon"];

/** Brand mark for the active model, falling back to a chip for local ones. */
const MODEL_MARKS: Array<[RegExp, IconType]> = [
  [/gpt|chatgpt|^o[1-9]/, ChatGptIcon],
  [/claude|anthropic/, ClaudeIcon],
  [/deepseek/, DeepseekIcon],
  [/gemini/, GoogleGeminiIcon],
  [/mistral|mixtral/, MistralIcon],
];

function modelMark(name: string): IconType {
  const id = (name || "").toLowerCase();
  return MODEL_MARKS.find(([pattern]) => pattern.test(id))?.[1] ?? CpuIcon;
}

/** The bar offers three shapes of reply; the rest stay in the engine. */
/** One colour per thinking level, matching the slider's ramp. */
const THINK_COLORS = ["#b7f0c8", "#ffe2a0", "#ffb59e", "#ff6a3d", "#7a1f1a"];

const BAR_MODES: Array<{ id: ReplyMode; label: string; icon: IconType }> = [
  { id: "talk", label: "Talk", icon: BubbleChatIcon },
  { id: "code", label: "Build", icon: CodeIcon },
  { id: "research", label: "Research", icon: TelescopeIcon },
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
  { cmd: "/model", hint: "show the active model and context" },
  { cmd: "/plan", hint: "plan a goal into steps" },
  { cmd: "/research", hint: "deep research → one .md report" },
  { cmd: "/new", hint: "create a project" },
  { cmd: "/show", hint: "show your projects" },
  { cmd: "/help", hint: "what Pip can do" },
  { cmd: "/clear", hint: "clear the conversation" },
  { cmd: "/chats", hint: "switch chats in this project" },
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
  items: PaletteItem[];
  index: number;
  /** Where the "@" that opened a file mention starts in the input. */
  mentionStart?: number;
}

function newConversation() {
  const at = new Date();
  return {
    id: `conv-${at.getTime().toString(36)}`,
    title: `Pip chat / ${at.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`,
  };
}

const HEAT_WEEKS = 18;

function startOfLocalDay(ts: number): Date {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d;
}

function heatKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function heatLabel(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function compactCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 ? 1 : 0)}m`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value % 1_000 ? 1 : 0)}k`;
  return String(value);
}

function heatLevel(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

/** Compact token label for the context dial (512k, 1.2m). */
function fmtCtx(n: number): string {
  if (!n) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}m`;
  // Keep one decimal under 10k: 8.8k is a very different number from 9k.
  if (n >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export default function Talk({
  engine,
  onOpenSection,
  onOpenProject,
  onChooseModel,
  projectId,
  onProjectChange,
  onTitle,
  onWorking,
  draft,
  autoSend,
  onDraftUsed,
  showPip = true,
  systemPrompt = "",
}: {
  engine: EngineState;
  onOpenSection?: (section: Section) => void;
  onOpenProject?: (projectId: string) => void;
  onChooseModel?: () => void;
  /** The project this Talk tab is bound to. */
  projectId?: string;
  /** Rebind this tab after the person picks another folder. */
  onProjectChange?: (project: { id: string; title: string }) => void;
  /** The tab title follows the conversation, not the project. */
  onTitle?: (title: string) => void;
  onWorking?: (working: boolean) => void;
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
    return Number.isFinite(n) ? Math.max(0, Math.min(4, Math.round(n))) : 2;
  });
  const [palette, setPalette] = useState<Palette | null>(null);
  const [view, setView] = useState<string>("pip"); // "pip" or a thread's todo_id
  const [chatsOpen, setChatsOpen] = useState(false);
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
  const [gitProjectId, setGitProjectId] = useState(projectId ?? "");
  const [dirBusy, setDirBusy] = useState(false);
  const [rewindBusy, setRewindBusy] = useState(false);
  const [gitCommits, setGitCommits] = useState<GitCommit[]>([]);
  const [gitBusy, setGitBusy] = useState(false);
  const [gitErr, setGitErr] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState("");
  const [nerd, setNerd] = useState(() => localStorage.getItem("typecode.nerd") === "1");
  const [chatTitle, setChatTitle] = useState("New chat");
  const reportedTitle = useRef("");
  const [sideTab, setSideTab] = useState<"commits" | "agents">("commits");
  const [agents, setAgents] = useState<SubagentView[]>([]);
  const [questions, setQuestions] = useState<{ id: string; questions: AskQuestion[] } | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [qAnswers, setQAnswers] = useState<Record<string, string>>({});
  const [qDraft, setQDraft] = useState("");
  const [qBusy, setQBusy] = useState(false);
  const [qErr, setQErr] = useState<string | null>(null);
  const [permission, setPermission] = useState<PermissionAsk | null>(null);
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [permissionErr, setPermissionErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [queued, setQueued] = useState<Array<{ text: string; images: string[] }>>([]);
  const [attachments, setAttachments] = useState<Array<{ id: string; name: string; dataUrl: string }>>([]);
  const [workspaceFiles, setWorkspaceFiles] = useState<Array<{ path: string; bytes: number }>>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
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
  const turnStartedAt = useRef(0);
  const firstToolOfTurn = useRef(true);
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
  const permissionRef = useRef(permission);
  /** Messages typed while Pip is working, in the order they were sent. */
  const queuedRef = useRef<Array<{ text: string; images: string[] }>>([]);
  /** Usage for the turn in flight; stamped onto the answer when it lands. */
  const turnUsage = useRef<TurnUsage | null>(null);
  const busyRef = useRef(busy);
  const failuresRef = useRef<string[]>([]);
  const replyRef = useRef("");
  const usedIntegrations = useRef<Array<{ kind: string; name: string }>>([]);
  const autoSteps = useRef(0);
  const lastFailures = useRef("");
  const writerAbort = useRef<AbortController | null>(null);
  const loopTimer = useRef<number | null>(null);
  const streamResolve = useRef<((ok: boolean) => void) | null>(null);
  const sendRef = useRef<(prompt?: string, auto?: boolean, base?: Turn[], images?: string[]) => Promise<void>>(
    async () => {},
  );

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
    permissionRef.current = permission;
  }, [permission]);

  // A queued message should survive a reload or a crash, so it is kept next to
  // the project it belongs to. Anything older than an hour is dropped.
  const queueKey = `typecode.queue.${projectId || "global"}`;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(queueKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as Array<{ text?: string; images?: string[]; ts?: number }>;
      const fresh = saved.filter((m) => m.text?.trim() && (!m.ts || Date.now() - m.ts < 60 * 60 * 1000));
      if (!fresh.length) {
        localStorage.removeItem(queueKey);
        return;
      }
      queuedRef.current = fresh.map((m) => ({ text: String(m.text), images: Array.isArray(m.images) ? m.images : [] }));
      setQueued(queuedRef.current);
    } catch {
      /* a broken entry is not worth a crash */
    }
  }, [queueKey]);

  useEffect(() => {
    try {
      if (!queued.length) localStorage.removeItem(queueKey);
      else localStorage.setItem(queueKey, JSON.stringify(queued.map((q) => ({ ...q, ts: Date.now() }))));
    } catch {
      /* storage full: the queue still works for this session */
    }
  }, [queued, queueKey]);
  useEffect(() => {
    busyRef.current = busy;
    onWorking?.(busy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  useEffect(() => {
    if (chatTitle && chatTitle !== reportedTitle.current) {
      reportedTitle.current = chatTitle;
      onTitle?.(chatTitle);
    }
    // onTitle is re-created every render; the guard keeps calls to real changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatTitle]);

  useEffect(() => {
    const sync = () => setNerd(localStorage.getItem("typecode.nerd") === "1");
    window.addEventListener("typecode:nerd", sync);
    return () => window.removeEventListener("typecode:nerd", sync);
  }, []);

  useEffect(() => {
    if (!sideOpen || sideTab !== "agents") return;
    let alive = true;
    const load = () => {
      void api
        .subagents()
        .then((r) => {
          if (alive) setAgents(r.agents);
        })
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 1500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [sideOpen, sideTab]);

  // The file list behind @mentions. Only a bound project has one.
  useEffect(() => {
    if (!projectId) {
      setWorkspaceFiles([]);
      return;
    }
    let alive = true;
    void api
      .workspace(projectId)
      .then((r) => {
        if (alive) setWorkspaceFiles(r.files ?? []);
      })
      .catch(() => {
        if (alive) setWorkspaceFiles([]);
      });
    return () => {
      alive = false;
    };
  }, [projectId]);
  useEffect(() => {
    sendRef.current = send;
  });

  // The chat strip: the live Pip chat first, then every run, newest first.
  const threads = useMemo(() => {
    const list = engine.snapshot?.threads ?? [];
    return [...list].sort((a, b) => (b.messages.at(-1)?.ts ?? 0) - (a.messages.at(-1)?.ts ?? 0));
  }, [engine.snapshot]);
  const thread = view === "pip" ? null : threads.find((t) => t.todo_id === view) ?? null;
  const projects = engine.snapshot?.projects ?? [];
  const threadProjectId = thread ? projectFor(engine.snapshot, thread.todo_id) : "";
  const gitProject = projects.find((p) => p.id === gitProjectId);
  const gitRevision = gitProject?.git ?? "";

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
    if (projectId) setGitProjectId(projectId);
  }, [projectId]);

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

  async function loadGit(projectId = gitProjectId) {
    if (!engine.online || !projectId) {
      setGitCommits([]);
      return;
    }
    setGitBusy(true);
    setGitErr(null);
    try {
      const history = await api.git(projectId, 365);
      setGitCommits(history.commits);
    } catch (e) {
      setGitErr(e instanceof Error ? e.message : String(e));
    } finally {
      setGitBusy(false);
    }
  }

  useEffect(() => {
    if (!sideOpen) return;
    const list = engine.snapshot?.projects ?? [];
    setGitProjectId((current) => {
      if (current && list.some((p) => p.id === current)) return current;
      return threadProjectId || list.find((p) => p.repo || p.root)?.id || list[list.length - 1]?.id || "";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideOpen, engine.snapshot, threadProjectId]);

  useEffect(() => {
    if (!sideOpen || !gitProjectId) return;
    void loadGit(gitProjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideOpen, gitProjectId, gitRevision]);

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
  /** The floating palette: slash commands at the start. */
  function palettesFor(value: string): Palette | null {
    const slash = /^\/(\w*)$/.exec(value);
    if (slash) {
      const q = slash[1].toLowerCase();
      const items = COMMANDS.filter((c) => c.cmd.slice(1).startsWith(q)).map((c) => ({ label: c.cmd, hint: c.hint, insert: `${c.cmd} ` }));
      return items.length ? { items, index: 0 } : null;
    }
    // @file — the workspace listing, offered from the caret's word.
    const mention = /(^|\s)@([\w./-]*)$/.exec(value);
    if (mention && workspaceFiles.length) {
      const q = mention[2].toLowerCase();
      const items = workspaceFiles
        .filter((file) => !q || file.path.toLowerCase().includes(q))
        .slice(0, 8)
        .map((file) => ({
          label: file.path,
          hint: file.bytes >= 1024 ? `${Math.round(file.bytes / 1024)} KB` : `${file.bytes} B`,
          insert: file.path,
        }));
      return items.length ? { items, index: 0, mentionStart: value.length - q.length - 1 } : null;
    }
    return null;
  }

  function acceptPalette(item: PaletteItem) {
    const start = palette?.mentionStart;
    if (start != null) setInput(`${input.slice(0, start)}@${item.insert} `);
    else setInput(item.insert);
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

  async function send(prompt?: string, auto = false, base?: Turn[], images?: string[]) {
    const raw = (prompt ?? input).trim();
    if (!raw) return;
    const carrying = images ?? attachments.map((a) => a.dataUrl);
    // A message typed while Pip is working waits its turn instead of being
    // dropped. It is sent as soon as the current turn lands.
    if (busy && !auto) {
      queuedRef.current = [...queuedRef.current, { text: raw, images: carrying }];
      setQueued(queuedRef.current);
      setInput("");
      setAttachments([]);
      setPalette(null);
      return;
    }
    if (!auto && streaming) return;
    // Editing an earlier message rewinds the conversation to that point and
    // sends the new text in its place.
    const history = base ?? (editing != null ? turns.slice(0, editing) : undefined);
    if (editing != null) setEditing(null);
    turnStartedAt.current = Date.now();
    firstToolOfTurn.current = true;
    usedIntegrations.current = [];
    if (!auto) {
      if (loopTimer.current) window.clearTimeout(loopTimer.current);
      loopTimer.current = null;
      autoSteps.current = 0;
      lastFailures.current = "";
    }
    cancelStream();
    setModeOpen(false);
    setContextOpen(false);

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
            cue(`status: ${pending} pending / ${c.activeRuns} runs / ${jobs} jobs / ${c.activeAgents} agents / ${c.paused ? "paused" : "live"}`);
            return;
          }
          case "model": {
            const model = engine.models?.provider.model ?? engine.config?.model ?? "no model";
            const ctx = engine.models?.contextLength ?? engine.config?.contextLength;
            cue(`${model}${ctx ? ` / ${ctx.toLocaleString()} token context` : ""}`);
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
              { role: "memory", text: rest ? `memory / ${rest}` : "memory", memories: r.memories },
            ]);
            return;
          }
          case "chats": {
            if (!projectId) {
              cue("open a project folder first — use the folder button at the top left");
              return;
            }
            if (rest.toLowerCase() === "new") {
              startNewChat();
              return;
            }
            if (!rest) {
              setInput("");
              setPalette(null);
              setErr(null);
                        setModeOpen(false);
              setReplyOpen(false);
              setContextOpen(false);
              setChatsOpen(true);
              return;
            }
            try {
              const list = await api.chats(projectId);
              const number = Number(rest);
              const chosen =
                Number.isFinite(number) && number >= 1
                  ? list.chats[number - 1]
                  : list.chats.find((c) => c.title.toLowerCase().includes(rest.toLowerCase()));
              if (!chosen) {
                cue(`no chat matched “${rest}”`);
                return;
              }
              await openChat(chosen);
              return;
            } catch (e) {
              setErr(e instanceof Error ? e.message : String(e));
              return;
            }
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
    setChatTitle("New chat");
      return;
    }
    if (!q) return;

    // The first line of the chat names the tab until the engine titles it.
    if (!turns.length) {
      const provisional = raw.replace(/\s+/g, " ").trim().slice(0, 44);
      conversation.current = { ...conversation.current, title: provisional };
      setChatTitle(provisional);
    }
    const source = history ?? turns;
    const hist = source
      .filter((t) => t.role === "you" || t.role === "pip")
      .map((t) => ({ role: t.role === "you" ? "user" : "assistant", content: t.text }));

    failuresRef.current = [];
    replyRef.current = "";
    questionsRef.current = null;
    setTurns((cur) => [...(history ?? cur), { role: "you", text: q, ts: turnStartedAt.current || Date.now() }]);
    setBusy(true);
    setQuestions(null);
    setQErr(null);
    setPermission(null);
    setPermissionErr(null);
    setPermissionBusy(false);
    setAttachments([]);
    turnUsage.current = null;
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
        projectId,
        images: carrying.length ? carrying : undefined,
        onStatus: (s) => setStatus(s),
        onThink: (t) => setThoughts((cur) => cur + t),
        onQuestion: (q) => {
          setQuestions(q);
          setQIndex(0);
          setQAnswers({});
          setQDraft("");
          setQErr(null);
        },
        onPermission: (ask) => {
          setPermission(ask);
          setPermissionErr(null);
        },
        onUsage: (counts) => {
          turnUsage.current = counts;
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
              copy[i] = { ...copy[i], before: d.before, after: d.after, beforeExists: d.beforeExists, reverted: false };
              return copy;
            }
            return [
              ...cur,
              {
                role: "diff",
                text: d.path,
                path: d.path,
                before: d.before,
                after: d.after,
                beforeExists: d.beforeExists,
                reverted: false,
              },
            ];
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
            else copy.push({ role: "pip", text: tok, id, ts: Date.now() });
            return copy;
          });
        },
        onNote: (text) => {
          const note = text.trim();
          if (note) setTurns((cur) => [...cur, { role: "note", text: note }]);
        },
        onStopped: () => {
          // The server stopped at a tool boundary (for example a stopped run).
          if (stopped.current) return;
          stopped.current = true;
          setStatus("stopped");
          setTurns((cur) => [...cur, { role: "cue", text: "stopped" }]);
        },
        onAction: (a) => {
          if (a.integration) {
            const exists = usedIntegrations.current.some(
              (item) => item.kind === a.integration!.kind && item.name === a.integration!.name,
            );
            if (!exists) usedIntegrations.current.push({ kind: a.integration.kind, name: a.integration.name });
          }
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
            const ts = firstToolOfTurn.current ? turnStartedAt.current || Date.now() : Date.now();
            firstToolOfTurn.current = false;
            copy.push({ role: "tool", text: a.label, tool: a.name, result: a.result, running, ts });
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
      setTurns((cur) => {
        const endedAt = Date.now();
        const copy = cur.map((t) => (t.role === "pip" ? { ...t, text: stripAutonomy(t.text) } : t));
        // Stamp the end of this turn's work log, even when no action was marked
        // as "starting". This is what keeps the elapsed timer from resetting.
        if (!firstToolOfTurn.current) {
          for (let i = copy.length - 1; i >= 0; i--) {
            const item = copy[i];
            if (item?.role === "tool") {
              copy[i] = { ...item, running: false, endedAt };
              break;
            }
          }
        }
        const settled = copy.map((t) => (t.role === "tool" && t.running ? { ...t, running: false, endedAt } : t));
        // Usage arrives before the answer text does, so it is stamped here,
        // once the final bubble exists.
        const counts = turnUsage.current;
        if (counts) {
          for (let i = settled.length - 1; i >= 0; i--) {
            if (settled[i]?.role !== "pip") continue;
            settled[i] = { ...settled[i], usage: counts };
            break;
          }
        }
        return settled;
      });
      // A turn that ends while the card is up leaves nothing to answer.
      setPermission(null);
      setPermissionErr(null);
      setPermissionBusy(false);
      // Send whatever was typed while this turn was running. A stopped turn
      // keeps the queue; the person can clear or resume it themselves.
      const next = stopped.current ? undefined : queuedRef.current.shift();
      if (next) {
        setQueued(queuedRef.current);
        window.setTimeout(() => void sendRef.current(next.text, false, undefined, next.images), 350);
      }
      engine.refresh();
      if (completed && !stopped.current && !abort.current?.signal.aborted) {
        setPipBurst(pipWorked.current);
        setMood("done");
        playChatDoneSound();
        window.dispatchEvent(new CustomEvent("typecode:chat-finished"));
        if (!questionsRef.current && !permissionRef.current && !next && autonomyRef.current > 0 && policyRef.current) {
          window.setTimeout(scheduleNext, 500);
        }
        const assistant = stripAutonomy(replyRef.current).trim();
        if (usedIntegrations.current.length) {
          const integrations = [...usedIntegrations.current];
          usedIntegrations.current = [];
          setTurns((cur) => [...cur, { role: "integrations", text: "", integrations }]);
        }
        if (projectId && raw.trim() && assistant) {
          void api
            .logChat({
              projectId,
              chatId: conversation.current.id,
              title: conversation.current.title,
              user: raw,
              assistant,
              userTs: turnStartedAt.current || undefined,
            })
            .then((saved) => {
              if (saved?.chat) {
                conversation.current = { id: saved.chat.id, title: saved.chat.title };
                setChatTitle(saved.chat.title);
              }
            })
            .catch(() => {
              /* a log write must never break the chat */
            });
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
    setPermission(null);
    setPermissionBusy(false);
    setPermissionErr(null);
    engine.refresh();
  }

  const escapeAt = useRef(0);

  // Escape twice in quick succession stops the running turn.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The permission card owns Escape while it is up: one press is Deny,
      // not the start of a double-press stop.
      if (permissionRef.current) return;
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
  const showThinking = busy && !questions && !permission && !(last?.role === "pip" && last.text.trim()) && !(last?.role === "tool" && last.running);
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
  // The provider reports the real prompt size, so use it once a turn has run.
  const lastUsage = [...turns].reverse().find((t) => t.usage)?.usage ?? null;
  // The dial is about the context window, so it reads the last call's size,
  // not the sum of every call in the turn (which is what it cost).
  const measured = lastUsage
    ? {
        prompt: lastUsage.context?.prompt ?? lastUsage.prompt,
        completion: lastUsage.context?.completion ?? lastUsage.completion,
      }
    : null;
  const contextUsed = measured ? measured.prompt + measured.completion : systemTokens + stateTokens + chatTokens;
  const contextActualPct = contextLimit ? Math.min(100, (contextUsed / contextLimit) * 100) : 0;
  const contextPct = Math.round(contextActualPct);
  const contextRemaining = Math.max(0, contextLimit - contextUsed);
  const promptPart = measured ? measured.prompt : systemTokens + stateTokens;
  const replyPart = measured ? measured.completion : chatTokens;
  // A floor on the used arc keeps the three parts legible when the context is
  // nearly empty (the dial is small, and most chats sit under one percent of
  // a 512k window). The popover prints the true percentage.
  const usedArc = Math.max(12, contextActualPct);
  const usedShare = contextUsed || 1;
  const sysArc = usedArc * (promptPart / usedShare);
  const stateArc = measured ? 0 : usedArc * (stateTokens / usedShare);
  const chatArc = usedArc * (replyPart / usedShare);
  const ctxRing = `conic-gradient(
    var(--ink) 0 ${sysArc}%,
    var(--ctx-2) ${sysArc}% ${sysArc + stateArc}%,
    var(--ctx-3) ${sysArc + stateArc}% ${usedArc}%,
    var(--hair) ${usedArc}% 100%
  )`;
  const boundProject = projectId ? engine.snapshot?.projects.find((p) => p.id === projectId) : undefined;
  const heat = useMemo(() => {
    const today = startOfLocalDay(Date.now());
    const start = new Date(today);
    start.setDate(today.getDate() - today.getDay() - (HEAT_WEEKS - 1) * 7);
    const byDay = new Map<string, GitCommit[]>();
    for (const commit of gitCommits) {
      const key = heatKey(startOfLocalDay(commit.ts));
      const list = byDay.get(key) ?? [];
      list.push(commit);
      byDay.set(key, list);
    }
    const days: Array<{ date: Date; key: string; commits: GitCommit[]; level: number }> = [];
    for (let i = 0; i < HEAT_WEEKS * 7; i++) {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      const key = heatKey(date);
      const commits = byDay.get(key) ?? [];
      days.push({ date, key, commits, level: heatLevel(commits.length) });
    }
    const inRange = gitCommits.filter((commit) => startOfLocalDay(commit.ts).getTime() >= start.getTime());
    return {
      days,
      total: inRange.length,
      insertions: inRange.reduce((sum, commit) => sum + commit.insertions, 0),
      deletions: inRange.reduce((sum, commit) => sum + commit.deletions, 0),
    };
  }, [gitCommits]);
  const selectedDay =
    heat.days.find((day) => day.key === selectedDayKey) ??
    [...heat.days].reverse().find((day) => day.commits.length) ??
    heat.days[heat.days.length - 1];
  const mcpLive = activeMcps.filter((server) => server.connected).length;

  function clearConversation() {
    setTurns([]);
    setErr(null);
    setInput("");
    setPalette(null);
    conversation.current = newConversation();
    setChatTitle("New chat");
    setModeOpen(false);
    setContextOpen(false);
    setView("pip");
  }

  function toggleReply() {
    setReplyOpen((v) => !v);
    setModeOpen(false);
    setContextOpen(false);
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

  function toggleMode() {
    setModeOpen((v) => !v);
    setReplyOpen(false);
    setContextOpen(false);
  }

  function toggleContext() {
    setContextOpen((v) => !v);
    setModeOpen(false);
    setReplyOpen(false);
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
    setPermission(null);
    setPermissionErr(null);
    setPermissionBusy(false);
    stopTurn();
  }

  async function decidePermission(decision: "allow" | "always" | "deny") {
    if (!permission || permissionBusy) return;
    setPermissionBusy(true);
    setPermissionErr(null);
    try {
      await api.answerPermission(permission.id, decision);
      setPermission(null);
    } catch (e) {
      setPermissionErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPermissionBusy(false);
    }
  }

  /** Load an earlier message back into the composer. Sending rewinds the chat
   *  to that point so the new wording replaces the old turn. */
  function readAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error ?? new Error("could not read that file"));
      reader.readAsDataURL(file);
    });
  }

  /** Images attach to the message; text files are pasted in as context. */
  function attachFiles(files: File[] | FileList) {
    const list = Array.from(files).slice(0, 4);
    for (const file of list) {
      const isImage = file.type.startsWith("image/");
      const isText =
        file.size <= 400_000 &&
        (file.type.startsWith("text/") ||
          /^(application\/(json|javascript|xml|x-yaml))$/.test(file.type) ||
          /\.(md|markdown|txt|ts|tsx|js|jsx|mjs|cjs|json|css|scss|html|py|go|rs|java|rb|sql|sh|ya?ml|toml|csv)$/i.test(
            file.name,
          ));
      if (isImage) {
        void readAsDataUrl(file).then((dataUrl) =>
          setAttachments((cur) =>
            [...cur, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: file.name || "image", dataUrl }].slice(
              0,
              4,
            ),
          ),
        );
      } else if (isText) {
        void file.text().then((text) => {
          const name = file.name || "file";
          setInput((cur) => `${cur}${cur.trim() ? "\n\n" : ""}${name}:\n\`\`\`\n${text.slice(0, 40_000)}\n\`\`\``);
        });
      }
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData?.files ?? []);
    const images = files.filter((file) => file.type.startsWith("image/"));
    if (!images.length) return;
    event.preventDefault();
    attachFiles(images);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files.length) return;
    event.preventDefault();
    attachFiles(files);
  }

  function removeAttachment(id: string) {
    setAttachments((cur) => cur.filter((a) => a.id !== id));
  }

  function startEdit(index: number) {
    const turn = turns[index];
    if (!turn || turn.role !== "you" || busy) return;
    setEditing(index);
    setInput(turn.text);
    setPalette(null);
    composer.current?.focus();
  }

  function cancelEdit() {
    setEditing(null);
    setInput("");
  }

  /** Send the turn that produced this answer again, dropping everything after it. */
  function retryFrom(index: number) {
    if (busy) return;
    let at = index;
    while (at >= 0 && turns[at]?.role !== "you") at--;
    if (at < 0) return;
    const prompt = turns[at].text;
    const base = turns.slice(0, at);
    setTurns(base);
    void send(prompt, false, base);
  }

  /** Keep this conversation up to here and carry on in a fresh chat. */
  function forkAt(index: number) {
    if (busy) return;
    const kept = turns.slice(0, index + 1);
    conversation.current = newConversation();
    setChatTitle("New chat");
    queuedRef.current = [];
    setQueued([]);
    setEditing(null);
    setTurns([...kept, { role: "cue", text: "forked into a new chat" }]);
  }

  function clearQueue() {
    queuedRef.current = [];
    setQueued([]);
  }

  async function openChat(chat: ChatSummary) {
    try {
      const detail = await api.chat(chat.id);
      setInput("");
      setPalette(null);
      setErr(null);
      setView("pip");
      setGitProjectId(chat.project_id);
      conversation.current = { id: chat.id, title: chat.title };
      setChatTitle(chat.title);
      setTurns([
        ...detail.messages.map((m) => ({
          role: m.role === "user" ? ("you" as const) : ("pip" as const),
          text: m.text,
          ts: m.ts,
        })),
        { role: "cue", text: `opened chat “${chat.title}”` },
      ]);
      setChatsOpen(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  function startNewChat() {
    setChatsOpen(false);
    setInput("");
    setPalette(null);
    setErr(null);
    setView("pip");
    conversation.current = newConversation();
    setChatTitle("New chat");
    setTurns([{ role: "cue", text: "started a new chat — the next turn will be saved in this project's chats folder" }]);
  }

  function rewindPoint(index: number): { ts: number; cut: number } | null {
    const turn = turns[index];
    if (!turn) return null;
    if (turn.role === "you") return turn.ts ? { ts: turn.ts, cut: index } : null;
    if (turn.role !== "pip") return null;
    for (let j = index - 1; j >= 0; j--) {
      const previous = turns[j];
      if (previous.role === "you") return previous.ts ? { ts: previous.ts, cut: j } : null;
    }
    return null;
  }

  async function rewindTo(point: { ts: number; cut: number }) {
    if (!projectId || rewindBusy) return;
    if (!window.confirm("Revert all file changes made from this message onward?")) return;
    setRewindBusy(true);
    try {
      const result = await api.rewind(projectId, { beforeTs: point.ts });
      const count = result.restored.length + result.deleted.length;
      setTurns((cur) => [
        ...cur,
        {
          role: "cue",
          text: count ? `rewound ${count} file${count === 1 ? "" : "s"} to this point` : "no file changes to rewind here",
        },
      ]);
      engine.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRewindBusy(false);
    }
  }

  async function changeDirectory() {
    if (dirBusy) return;
    try {
      let picked: string | null = null;
      if (isTauri()) {
        const home = await workbench.root().catch(() => "");
        picked = await workbench.pickFolder(home);
      } else {
        picked = window.prompt("Project folder path");
      }
      if (!picked) return;
      setDirBusy(true);
      setErr(null);
      const result = await api.openRepo(picked);
      onProjectChange?.(result.project);
      setGitProjectId(result.project.id);
      conversation.current = newConversation();
    setChatTitle("New chat");
      setTurns([{ role: "cue", text: `changed folder to ${result.project.title}` }]);
    } catch (err) {
      const message = err instanceof Error ? err.message : typeof err === "string" ? err : "";
      setErr(message || "could not change folder");
    } finally {
      setDirBusy(false);
    }
  }

  return (
    <div className={`chat${sideOpen ? " side-open" : ""}`}>
      <header className="talk-head">
        <button
          className="talk-dir"
          onClick={() => void changeDirectory()}
          title={boundProject?.root ?? "Choose a project folder"}
          disabled={dirBusy}
        >
          <Icon icon={Folder01Icon} size={14} />
          <span>{dirBusy ? "changing…" : boundProject?.title ?? "Choose folder"}</span>
        </button>

        <div className="talk-head-right">
        {nerd ? <div className="ctx-wrap" ref={contextMenu}>
          <button
            className={`ctx-dial${contextOpen ? " open" : ""}`}
            onClick={toggleContext}
            title={
              contextLimit
                ? `${contextUsed.toLocaleString()} of ${contextLimit.toLocaleString()} tokens`
                : "Context usage"
            }
            aria-haspopup="dialog"
            aria-expanded={contextOpen}
            aria-label="Context usage"
          >
            <span className="ctx-ring" style={{ background: ctxRing }} />
            <span className="ctx-value">{contextPct}%</span>
          </button>

          {contextOpen ? (
            <div className="ctx-popover panel" role="dialog" aria-label="Context usage">
              <div className="ctx-pop-head">
                <span>Context</span>
                <strong>{contextPct}%</strong>
              </div>
              <div className="ctx-tokens">
                {contextUsed.toLocaleString()} / {contextLimit.toLocaleString()} tokens
              </div>
              <div className="ctx-bar">
                <i className="seg-1" style={{ width: `${sysArc}%` }} />
                <i className="seg-2" style={{ width: `${stateArc}%` }} />
                <i className="seg-3" style={{ width: `${chatArc}%` }} />
              </div>
              <div className="ctx-legend">
                <div>
                  <i className="seg-1" />
                  <span>{measured ? "prompt" : "system"}</span>
                  <b>{fmtCtx(measured ? measured.prompt : systemTokens + stateTokens)}</b>
                </div>
                {measured ? null : (
                  <div>
                    <i className="seg-2" />
                    <span>chat</span>
                    <b>{fmtCtx(chatTokens)}</b>
                  </div>
                )}
                {measured ? (
                  <div>
                    <i className="seg-3" />
                    <span>reply</span>
                    <b>{fmtCtx(measured.completion)}</b>
                  </div>
                ) : null}
                <div>
                  <i className="seg-track" />
                  <span>left</span>
                  <b>{fmtCtx(contextRemaining)}</b>
                </div>
              </div>
              <p className="ctx-note">
                {measured ? "Measured from the last turn's prompt and reply." : "Estimated from this chat and the live project state."}
              </p>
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
        </div> : null}
        <button
          className={`talk-side-toggle${sideOpen ? " on" : ""}`}
          onClick={() => setSideOpen((v) => !v)}
          title="Project history"
          aria-label="Toggle project history sidebar"
          aria-expanded={sideOpen}
          aria-controls="talk-sidebar"
        >
          <Icon icon={SidebarLeft01Icon} size={14} />
        </button>
        </div>
      </header>

      {sideOpen ? (
        <aside className="talk-side" id="talk-sidebar" aria-label="Workspace context">
          <div className="talk-side-head">
            <div>
              <h2>{gitProject?.title || "History"}</h2>
            </div>
            <div className="talk-side-head-actions">
              <button className="talk-side-refresh" onClick={() => { void loadSide(); void loadGit(); }} disabled={sideBusy || gitBusy} title="Refresh history and context">
                {sideBusy ? "…" : "↻"}
              </button>
              <button className="talk-side-close" onClick={() => setSideOpen(false)} title="Close sidebar" aria-label="Close sidebar">
                ×
              </button>
            </div>
          </div>

          <div className="talk-side-switch" role="group" aria-label="Sidebar view">
            <button className={sideTab === "commits" ? "on" : ""} onClick={() => setSideTab("commits")}>
              Commits
            </button>
            <button className={sideTab === "agents" ? "on" : ""} onClick={() => setSideTab("agents")}>
              Subagents
            </button>
          </div>

          <div className={`talk-side-scroll${sideTab === "agents" ? " agents-only" : ""}`}>
            {sideTab === "agents" ? (
              <section className="talk-side-section talk-side-agents">
                {agents.length ? (
                  agents.map((agent) => (
                    <div className={`agent-row ${agent.status}`} key={agent.id}>
                      <AgentDot
                        shape={agent.shape}
                        colour={agent.status === "running" ? agent.colour : "var(--faint)"}
                        size={22}
                        active={agent.status === "running"}
                      />
                      <div className="agent-main">
                        <span className="agent-name">{agent.name}</span>
                        <span className="agent-task">{agent.status === "running" ? agent.action || agent.task : agent.summary || agent.task}</span>
                      </div>
                      <span className="agent-state">{agent.status === "running" ? "working" : agent.status}</span>
                    </div>
                  ))
                ) : (
                  <p className="talk-side-empty">
                    No subagents yet. Ask Pip to start one and it works here while you keep talking.
                  </p>
                )}
              </section>
            ) : null}
            {sideErr ? <div className="talk-side-error">{sideErr}</div> : null}

            <section className="talk-side-section talk-side-project">
              <select
                className="talk-side-select"
                value={gitProjectId}
                onChange={(e) => setGitProjectId(e.target.value)}
                aria-label="Choose a project"
              >
                <option value="">Choose a project…</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>{project.title}</option>
                ))}
              </select>
            </section>

            <section className="talk-side-section talk-side-activity">
              {gitErr ? <div className="talk-side-error">{gitErr}</div> : null}
              <div className="talk-heat" role="grid" aria-label="Commits over the last 18 weeks">
                {heat.days.map((day) => (
                  <button
                    key={day.key}
                    type="button"
                    className={`heat-cell lvl-${day.level}${selectedDay?.key === day.key ? " sel" : ""}`}
                    title={`${heatLabel(day.date)} / ${day.commits.length} commit${day.commits.length === 1 ? "" : "s"}`}
                    aria-label={`${heatLabel(day.date)}, ${day.commits.length} commits`}
                    onClick={() => setSelectedDayKey(day.key)}
                  />
                ))}
              </div>
              {selectedDay ? (
                <div className="talk-day">
                  <div className="talk-day-head">
                    <b>{heatLabel(selectedDay.date)}</b>
                  </div>
                  {selectedDay.commits.slice(0, 3).map((commit) => (
                    <div className="talk-day-commit" key={commit.hash} title={commit.subject}>
                      <span className="mono">{commit.short}</span>
                      <span className="talk-day-subject">{commit.subject}</span>
                      <i>+{compactCount(commit.insertions)} −{compactCount(commit.deletions)}</i>
                    </div>
                  ))}
                  {selectedDay.commits.length > 3 ? (
                    <span className="talk-day-more">+{selectedDay.commits.length - 3} more</span>
                  ) : null}
                </div>
              ) : null}
            </section>

            <section className="talk-side-section talk-side-vitals">
              <div className="talk-vitals">
                <div className="talk-vital" title={lspWorkspace || "Language servers"}>
                  <span className="talk-vital-label">LSP</span>
                  <span className="talk-vital-cells">
                    {lspServers.length ? (
                      lspServers.map((server) => (
                        <i
                          key={server.command}
                          className={`vital-cell ${server.installed ? "on" : "off"}`}
                          title={`${server.command} / ${server.installed ? "ready" : "missing"}`}
                        />
                      ))
                    ) : (
                      <i className="vital-cell empty" />
                    )}
                  </span>
                  <span className="talk-vital-count">{installedLsps}/{lspServers.length}</span>
                </div>
                <div className="talk-vital" title="MCP servers">
                  <span className="talk-vital-label">MCP</span>
                  <span className="talk-vital-cells">
                    {activeMcps.length ? (
                      activeMcps.map((server) => (
                        <button
                          type="button"
                          key={server.name}
                          className={`vital-cell ${server.connected ? "on" : "off"}`}
                          title={`${server.name} / ${server.connected ? "live" : "off"}`}
                          aria-label={`${server.name}, ${server.connected ? "live" : "off"}`}
                          onClick={() => {
                            setSideOpen(false);
                            onOpenSection?.("mcps");
                          }}
                        />
                      ))
                    ) : (
                      <i className="vital-cell empty" />
                    )}
                  </span>
                  <span className="talk-vital-count">{mcpLive}/{activeMcps.length}</span>
                </div>
                <div className="talk-vital" title="Open todos">
                  <span className="talk-vital-label">Todo</span>
                  <span className="talk-vital-cells">
                    {openTodos.length ? (
                      openTodos.slice(0, 12).map((todo) => (
                        <button
                          type="button"
                          key={todo.id}
                          className="vital-cell todo"
                          title={todo.title}
                          aria-label={todo.title}
                          onClick={() => {
                            setSideOpen(false);
                            onOpenProject?.(todo.projectId);
                          }}
                        />
                      ))
                    ) : (
                      <i className="vital-cell empty" />
                    )}
                  </span>
                  <span className="talk-vital-count">{openTodos.length}</span>
                </div>
              </div>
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
            if (t.role === "cue") return <div key={i} className="cue-line">{t.text}</div>;
            if (t.role === "integrations")
              return (
                <div className="turn-integrations" key={i}>
                  <span className="turn-integrations-icons">
                    {(t.integrations ?? []).map((item) => (
                      <IntegrationIcon key={`${item.kind}:${item.name}`} kind={item.kind} name={item.name} />
                    ))}
                  </span>
                </div>
              );
            if (t.role === "stop")
              return (
                <div key={i} className="stop-rule" role="separator" aria-label="stopped">
                  <span>{t.text}</span>
                </div>
              );
            if (t.role === "sources") return <RagSources key={i} sources={t.sources ?? []} />;
            if (t.role === "diff")
              return (
                <DiffView
                  key={i}
                  path={t.path ?? t.text}
                  before={t.before ?? ""}
                  after={t.after ?? ""}
                  projectId={projectId}
                  beforeExists={t.beforeExists}
                  reverted={t.reverted}
                  onReverted={() =>
                    setTurns((cur) => cur.map((item, at) => (at === i ? { ...item, reverted: true } : item)))
                  }
                />
              );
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
            if (t.role === "note")
              return (
                <div key={i} className="worklog-note">
                  {t.text}
                </div>
              );
            if (t.role === "tool") {
              // Consecutive tool steps are one work log. The first row owns the
              // group; the rest render nothing so the timeline stays together.
              if (i > 0 && turns[i - 1]?.role === "tool") return null;
              const group: Turn[] = [];
              for (let j = i; j < turns.length; j++) {
                const item = turns[j];
                if (!item || item.role !== "tool") break;
                group.push(item);
              }
              return <WorkLog key={`work-${i}`} actions={group} active={busy && i + group.length === turns.length} />;
            }
            const streaming = t.role === "pip" && busy && i === turns.length - 1;
            const point = rewindPoint(i);
            const canRewind = !!point && !!projectId && !streaming;
            const showCopy = t.role === "pip" && t.text.trim() && !streaming;
            const canEdit = t.role === "you" && !busy;
            const canRetry = t.role === "pip" && !streaming && !busy && i === turns.length - 1;
            const canFork = t.role === "pip" && !streaming && !busy;
            return (
              <div key={i} className={`turn ${t.role}`}>
                <div className="body">
                  <div className={`bubble${streaming ? " streaming" : ""}`}>
                    {t.role === "pip" ? <Markdown text={t.text} /> : <Mentions text={t.text} />}
                    {streaming ? <span className="pixel-caret" aria-hidden="true" /> : null}
                  </div>
                  {showCopy || canRewind || canEdit || canRetry || canFork || (!!t.usage && !streaming) ? (
                    <div className="bubble-actions">
                      {showCopy ? <CopyBtn text={t.text} /> : null}
                      {t.usage && !streaming && nerd ? <UsageLine usage={t.usage} /> : null}
                      {canEdit ? (
                        <MessageAction icon={PencilEdit01Icon} label="Edit" onClick={() => startEdit(i)} />
                      ) : null}
                      {canRetry ? (
                        <MessageAction icon={Refresh01Icon} label="Retry" onClick={() => retryFrom(i)} />
                      ) : null}
                      {canFork ? (
                        <MessageAction icon={GitForkIcon} label="Fork" onClick={() => forkAt(i)} />
                      ) : null}
                      {canRewind && point ? (
                        <MessageAction
                          icon={UndoIcon}
                          label="Revert the files from here"
                          disabled={rewindBusy}
                          onClick={() => void rewindTo(point)}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })
        )}

        {!questions && (showThinking || thoughts) ? (
          <div className={`thinking ${showThoughts ? "open" : ""}`}>
            <button className="ghost-toggle" onClick={() => setShowThoughts((v) => !v)} disabled={!thoughts}>
              {busy ? (
                <img
                  className="spinner-gif"
                  src="/spinner.gif"
                  width={22}
                  height={22}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                />
              ) : null}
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
        {editing != null ? (
          <div className="composer-edit">
            <span>Editing an earlier message. Sending starts the conversation again from here.</span>
            <button type="button" onClick={cancelEdit}>
              Cancel
            </button>
          </div>
        ) : null}
        {queued.length ? (
          <div className="composer-queue">
            <span>
              {queued.length === 1 ? "1 message waiting" : `${queued.length} messages waiting`}
            </span>
            <button type="button" onClick={clearQueue}>
              Clear
            </button>
          </div>
        ) : null}
        {permission ? (
          <PermissionCard
            ask={permission}
            busy={permissionBusy}
            error={permissionErr}
            onDecide={decidePermission}
          />
        ) : null}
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
          className={`composer-float${questions || permission ? " is-hidden" : ""}${autonomy > 0 ? " autonomous" : ""}${streaming ? " streaming" : ""}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
        >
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
                <span className="research-strip-hint">one .md / every source</span>
              </div>
            </div>
          ) : null}

          {attachments.length ? (
            <div className="composer-attachments">
              {attachments.map((a) => (
                <figure className="attachment" key={a.id}>
                  <img src={a.dataUrl} alt={a.name} />
                  <button type="button" onClick={() => removeAttachment(a.id)} aria-label={`Remove ${a.name}`}>
                    ×
                  </button>
                </figure>
              ))}
            </div>
          ) : null}
          <div className="composer-input">
          <textarea
            ref={composer}
            className={`${autonomy > 0 ? "autonomous-input" : ""}${streaming ? " streaming-input" : ""}`}
            value={input}
            rows={1}
            placeholder={busy ? "Pip is working — type to queue the next message" : "Ask Pip — / commands"}
            onChange={(e) => {
              if (streaming) cancelStream();
              const v = e.target.value;
              setInput(v);
              setPalette(palettesFor(v));
            }}
            onPaste={handlePaste}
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
              <Icon icon={Add01Icon} size={16} />
            </button>

            <div className="composer-meta">
            <button
              className="meta-seg model-chip"
              onClick={onChooseModel}
              title={activeModel || "Choose a model"}
              aria-label={`Model: ${activeModel || "none"}`}
            >
              <Icon icon={modelMark(activeModel)} size={15} />
            </button>

            <div className="mode-wrap" ref={replyMenu}>
              <button
                className={`mode-chip meta-seg${replyOpen ? " open" : ""}`}
                onClick={toggleReply}
                title={`Reply mode: ${BAR_MODES.find((m) => m.id === replyMode)?.label ?? "Talk"}`}
                aria-label="Reply mode"
                aria-haspopup="dialog"
                aria-expanded={replyOpen}
              >
                <Icon
                  icon={(BAR_MODES.find((m) => m.id === replyMode) ?? BAR_MODES[0]).icon}
                  size={15}
                />
              </button>
              {replyOpen ? (
                <div className="mode-popover panel reply-pop" role="dialog" aria-label="Reply mode">
                  <div className="reply-pop-head">Reply mode</div>
                  {BAR_MODES.map((m) => (
                    <button
                      key={m.id}
                      className={`reply-opt${replyMode === m.id ? " on" : ""}`}
                      onClick={() => chooseMode(m.id)}
                    >
                      <span className="reply-opt-main">
                        <b>{m.label}</b>
                        <span>{REPLY_MODES.find((r) => r.id === m.id)?.hint ?? ""}</span>
                      </span>
                      {replyMode === m.id ? <span className="reply-check">✓</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="mode-wrap" ref={modeMenu}>
              <button
                className={`mode-chip meta-seg${modeOpen ? " open" : ""}`}
                onClick={toggleMode}
                title={`Thinking: ${thinkingLabel}`}
                aria-label={`Thinking: ${thinkingLabel}`}
                aria-haspopup="dialog"
                aria-expanded={modeOpen}
              >
                <span
                  className="thinking-arrow"
                  style={{
                    color: THINK_COLORS[thinking] ?? THINK_COLORS[0],
                    transform: `rotate(${180 - Math.max(0, Math.min(4, thinking)) * 45}deg)`,
                  }}
                >
                  <Icon icon={ArrowUp02Icon} size={14} />
                </span>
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
                className={`mode-chip meta-seg autonomy-chip${autonomyOpen ? " open" : ""}`}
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
                  <Icon icon={ArrowUp01Icon} size={17} />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
      {chatsOpen && projectId ? (
        <ChatsModal
          projectId={projectId}
          projectTitle={boundProject?.title}
          onClose={() => setChatsOpen(false)}
          onOpen={(chat) => void openChat(chat)}
          onNew={startNewChat}
        />
      ) : null}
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

function MessageAction({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: Parameters<typeof Icon>[0]["icon"];
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="msg-action"
      type="button"
      aria-label={label}
      data-tip={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon icon={icon} size={13} />
    </button>
  );
}

function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <MessageAction
      icon={done ? Tick02Icon : Copy01Icon}
      label={done ? "Copied" : "Copy"}
      onClick={() => {
        void copyText(text).then((ok) => {
          if (!ok) return;
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        });
      }}
    />
  );
}
