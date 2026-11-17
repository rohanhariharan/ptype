import type {
  Account,
  NearbyRoom,
  PorchState,
  AskQuestion,
  AuthPoll,
  AuthProvider,
  AuthResp,
  Config,
  ControlState,
  DeviceInfo,
  DeviceStart,
  FileText,
  GitHistory,
  Job,
  IntegrationExport,
  Integrations,
  JobPreset,
  LspServersResp,
  Billing,
  License,
  McpServerInput,
  McpServerStatus,
  MemoryEntry,
  MemoryLevel,
  MemoryLevelRow,
  RagGraph,
  RagProgress,
  RagResult,
  RagStatus,
  ResearchConfig,
  RepoSetupEvent,
  MeshLaunch,
  MeshResp,
  ModelsResp,
  ModelProbe,
  SettingsResp,
  TodoItem,
  ChatTodo,
  NewRequest,
  PathInfo,
  PermissionAsk,
  SubagentView,
  TurnUsage,
  Plugin,
  PluginsResp,
  PresetsResp,
  ChangeRecord,
  ChatDetail,
  ChatSearchHit,
  ChatSummary,
  Connector,
  Project,
  ProjectCard,
  ProjectCommands,
  ProviderConfig,
  Run,
  Skill,
  Snapshot,
  TableResp,
  ThreadDetail,
  RewindResult,
  DevServer,
  Todo,
  WorkspaceListing,
} from "./types";

const BASE_KEY = "ptype.base";
const DEVICE_KEY = "ptype.key";

export function getBase(): string {
  return localStorage.getItem(BASE_KEY) || "http://localhost:8787";
}
export function setBase(url: string): void {
  localStorage.setItem(BASE_KEY, url.replace(/\/$/, ""));
}
export function getDeviceKey(): string {
  return localStorage.getItem(DEVICE_KEY) || "dev-demo";
}
export function setDeviceKey(k: string): void {
  localStorage.setItem(DEVICE_KEY, k);
}

/** The engine's live change stream (Server-Sent Events). */
export function eventsUrl(): string {
  return getBase() + "/api/events";
}

async function j<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(getBase() + path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const b = (await res.json()) as { error?: string };
      if (b.error) msg = b.error;
    } catch {
      /* non-json */
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

type StreamEvent = {
  token?: string;
  note?: string;
  action?: { name?: string; label: string; result?: string; memory?: MemoryEntry; sources?: RagResult[]; integration?: { kind: string; name: string } };
  status?: string;
  think?: string;
  card?: ProjectCard;
  diff?: { path: string; before: string; after: string; beforeExists?: boolean };
  question?: { id: string; questions: AskQuestion[] };
  permission?: PermissionAsk;
  usage?: TurnUsage;
  sources?: RagResult[];
  stopped?: boolean;
  error?: string;
};

/** POST to an engine SSE endpoint and hand each event to `onEvent`. */
async function openSse(path: string, body: unknown, onEvent: (ev: StreamEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(getBase() + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`stream: ${res.status} ${res.statusText}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      let ev: StreamEvent;
      try {
        ev = JSON.parse(data) as StreamEvent;
      } catch {
        continue;
      }
      onEvent(ev);
    }
  }
}

async function openStream(body: unknown, onEvent: (ev: StreamEvent) => void, signal?: AbortSignal): Promise<void> {
  return openSse("/api/llm/stream", body, onEvent, signal);
}

/** Initialize a folder as a repo and stream each setup step. */
async function setupRepo(
  path: string,
  opts: { name?: string; visibility?: "private" | "public"; github?: boolean },
  onEvent: (ev: RepoSetupEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(getBase() + "/api/repos/init", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path, ...opts }),
    signal,
  });
  if (!res.ok || !res.body) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      /* non-json */
    }
    throw new Error(message);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        onEvent(JSON.parse(data) as RepoSetupEvent);
      } catch {
        /* ignore malformed line */
      }
    }
  }
}

export const api = {
  health: () => j<{ ok: boolean }>("/api/health").then(() => true).catch(() => false),

  config: () => j<Config>("/api/config"),

  integrations: () => j<Integrations>("/api/integrations"),

  saveIntegrations: (input: {
    obsidian?: { vaultPath: string; folder: string; enabled: boolean };
    notion?: { parentPageId: string; enabled: boolean; token?: string; clearToken?: boolean };
  }) => j<Integrations>("/api/integrations", { method: "POST", body: JSON.stringify(input) }),

  exportReport: (target: "obsidian" | "notion", path: string, title?: string) =>
    j<IntegrationExport>("/api/integrations/export", {
      method: "POST",
      body: JSON.stringify({ target, path, title }),
    }),

  setProvider: (p: Partial<ProviderConfig>) =>
    j<Config & ProviderConfig>("/api/config", { method: "POST", body: JSON.stringify(p) }),

  models: () => j<ModelsResp>("/api/models"),

  /** This chat's own list, which the agent writes through typecode-todo. */
  chatTodos: (chat: string) => j<{ items: ChatTodo[] }>(`/api/chat-todos?chat=${encodeURIComponent(chat)}`),

  /** The todo list the person and the agent share. */
  todos: () => j<{ items: TodoItem[] }>("/api/todos"),
  addTodo: (text: string) =>
    j<{ item: TodoItem; items: TodoItem[] }>("/api/todos", { method: "POST", body: JSON.stringify({ text }) }),
  updateTodo: (id: string, patch: { text?: string; done?: boolean }) =>
    j<{ item: TodoItem; items: TodoItem[] }>(`/api/todos/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  removeTodo: (id: string) =>
    j<{ items: TodoItem[] }>(`/api/todos/${encodeURIComponent(id)}`, { method: "DELETE" }),
  clearTodos: () => j<{ removed: number; items: TodoItem[] }>("/api/todos/clear", { method: "POST" }),

  /** The settings file: read it, merge a section, or hand it to the editor. */
  settings: () => j<SettingsResp>("/api/settings"),
  saveSettings: (patch: { app?: Record<string, unknown>; chat?: Record<string, unknown> }) =>
    j<SettingsResp>("/api/settings", { method: "POST", body: JSON.stringify(patch) }),
  openSettings: () => j<{ ok: boolean; path: string }>("/api/settings/open", { method: "POST" }),
  /** Re-read the file and adopt it (so a hand edit lands without a restart). */
  reloadSettings: () => j<SettingsResp & { provider?: unknown }>("/api/settings/reload", { method: "POST" }),

  /** The models one endpoint offers, without making it the active one. */
  probeModels: (body: { kind: string; url: string; apiKey?: string }) =>
    j<ModelProbe>("/api/models/probe", { method: "POST", body: JSON.stringify(body) }),

  /** A real one-shot completion against the active provider — not a model list. */
  testModel: () =>
    j<{ ok: boolean; model: string; ms: number; sample: string }>("/api/llm/test", { method: "POST" }),

  answerQuestions: (id: string, answers: Record<string, string>) =>
    j<{ ok: boolean }>("/api/llm/answer", { method: "POST", body: JSON.stringify({ id, answers }) }),

  /** Put one file back to the state a run found it in, or remove a created one. */
  restoreFile: (path: string, text: string, exists: boolean, projectId?: string) =>
    j<{ ok: boolean; output: string }>("/api/fs/restore", {
      method: "POST",
      body: JSON.stringify({ path, text, exists, project_id: projectId }),
    }),

  answerPermission: (id: string, decision: "allow" | "always" | "deny") =>
    j<{ ok: boolean }>("/api/llm/permission", { method: "POST", body: JSON.stringify({ id, decision }) }),

  subagents: () => j<{ agents: SubagentView[] }>("/api/subagents"),

  permissions: () => j<{ rules: { tool: string; project: string }[] }>("/api/permissions"),

  clearPermissions: () => j<{ rules: [] }>("/api/permissions", { method: "DELETE" }),

  info: (key = getDeviceKey()) => j<DeviceInfo>(`/api/device/${encodeURIComponent(key)}`),

  snapshot: (key = getDeviceKey()) => j<Snapshot>(`/api/device/${encodeURIComponent(key)}/snapshot`),

  createProject: (title: string, description = "", dueHours?: number, bufferHours?: number) =>
    j<{ project: Project }>(`/api/device/${encodeURIComponent(getDeviceKey())}/projects`, {
      method: "POST",
      body: JSON.stringify({ title, description, dueHours, bufferHours }),
    }),

  /** Open a real repository. Default mode is an isolated worktree. */
  openRepo: (
    path: string,
    opts: { mode?: "worktree" | "direct"; branch?: string; title?: string; description?: string } = {},
  ) =>
    j<{
      project: Project;
      opened: {
        repo: string;
        root: string;
        branch: string;
        name: string;
        mode: "worktree" | "direct";
        worktree: boolean;
        dirty: boolean;
        commands: ProjectCommands;
      };
      reused: boolean;
    }>("/api/projects/open", { method: "POST", body: JSON.stringify({ path, ...opts }) }),

  repoInspect: (path: string) =>
    j<{ repo: { repo: string; name: string; branch: string; head: string; dirty: boolean }; commands: ProjectCommands }>(
      "/api/repos/inspect",
      { method: "POST", body: JSON.stringify({ path }) },
    ),

  setupRepo,

  git: (projectId: string, limit = 30) =>
    j<GitHistory>(`/api/projects/${encodeURIComponent(projectId)}/git?limit=${limit}`),

  changes: (projectId: string, limit = 100) =>
    j<{ changes: ChangeRecord[] }>(`/api/projects/${encodeURIComponent(projectId)}/changes?limit=${limit}`),

  chats: (projectId: string) =>
    j<{ chats: ChatSummary[] }>(`/api/projects/${encodeURIComponent(projectId)}/chats`),

  connectors: () => j<{ connectors: Connector[] }>("/api/connectors"),

  saveConnector: (body: Partial<Connector> & { kind: Connector["kind"]; name: string; url: string }) =>
    j<{ connector: Connector; connectors: Connector[] }>("/api/connectors", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  deleteConnector: (id: string) =>
    j<{ ok: boolean; connectors: Connector[] }>(`/api/connectors/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  readInbox: (id: string, body: { query?: string; limit?: number; mailbox?: string }) =>
    j<{
      connector: Connector;
      messages: Array<{ uid: number; subject: string; from: string; date: string; seen: boolean }>;
    }>(`/api/connectors/${encodeURIComponent(id)}/inbox`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  testConnector: (id: string) =>
    j<{ ok: boolean; status: number; error?: string }>(`/api/connectors/${encodeURIComponent(id)}/test`, {
      method: "POST",
    }),

  chat: (chatId: string) => j<ChatDetail>(`/api/chats/${encodeURIComponent(chatId)}`),

  deleteChat: (chatId: string) => j<{ ok: boolean }>(`/api/chats/${encodeURIComponent(chatId)}`, { method: "DELETE" }),

  searchChats: (query: string) =>
    j<{ results: ChatSearchHit[] }>(`/api/chats/search?q=${encodeURIComponent(query)}`),

  renameChat: (chatId: string, title: string) =>
    j<{ chat: ChatSummary; path: string }>(`/api/chats/${encodeURIComponent(chatId)}/rename`, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),

  logChat: (body: {
    projectId: string;
    chatId: string;
    title?: string;
    user: string;
    assistant: string;
    /** What the turn did, saved so the next session can read it back. */
    work?: Array<{ tool?: string; label: string; result?: string }>;
    userTs?: number;
  }) =>
    j<{ chat: ChatSummary; path: string }>("/api/chats/log", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  rewind: (projectId: string, body: { changeId?: string; beforeTs?: number }) =>
    j<RewindResult>(`/api/projects/${encodeURIComponent(projectId)}/rewind`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  commands: (projectId: string) =>
    j<{ commands: ProjectCommands }>(`/api/projects/${encodeURIComponent(projectId)}/commands`),

  refreshCommands: (projectId: string) =>
    j<{ commands: ProjectCommands }>(`/api/projects/${encodeURIComponent(projectId)}/commands`, {
      method: "POST",
    }),

  startServer: (projectId: string, opts: { command?: string; port?: number; label?: string; waitMs?: number } = {}) =>
    j<{ server: DevServer; surface?: unknown }>(`/api/projects/${encodeURIComponent(projectId)}/serve`, {
      method: "POST",
      body: JSON.stringify(opts),
    }),

  stopServer: (projectId: string) =>
    j<{ server: DevServer | null }>(`/api/projects/${encodeURIComponent(projectId)}/serve/stop`, {
      method: "POST",
    }),

  server: (projectId: string) =>
    j<{ server: DevServer | null }>(`/api/projects/${encodeURIComponent(projectId)}/serve`),

  servers: () => j<{ servers: DevServer[] }>("/api/servers"),

  /** Porch: the lobby on the local network. */
  porch: () => j<PorchState>("/api/porch"),
  porchOpen: () => j<PorchState>("/api/porch/open", { method: "POST" }),
  porchClose: () => j<PorchState>("/api/porch/close", { method: "POST" }),
  porchNearby: (fresh = false) => j<{ rooms: NearbyRoom[] }>(`/api/porch/nearby${fresh ? "?fresh=1" : ""}`),
  porchJoin: (url: string) =>
    j<PorchState & { ok: boolean }>("/api/porch/join", { method: "POST", body: JSON.stringify({ url }) }),
  porchLeave: () => j<PorchState>("/api/porch/leave", { method: "POST" }),
  porchRename: (name: string) =>
    j<{ roomName: string }>("/api/porch/name", { method: "PUT", body: JSON.stringify({ name }) }),
  porchHostLink: () => j<{ ok: boolean; url: string }>("/api/porch/host", { method: "POST" }),
  porchRoom: (open: boolean) =>
    j<{ room: { open: boolean } }>("/api/porch/room", { method: "POST", body: JSON.stringify({ open }) }),
  porchAllow: (id: string) =>
    j<PorchState & { ok: boolean }>("/api/porch/allow", { method: "POST", body: JSON.stringify({ id }) }),
  porchDeny: (id: string) =>
    j<PorchState & { ok: boolean }>("/api/porch/deny", { method: "POST", body: JSON.stringify({ id }) }),
  porchKick: (id: string) =>
    j<PorchState & { ok: boolean }>("/api/porch/kick", { method: "POST", body: JSON.stringify({ id }) }),

  createRequests: (requests: NewRequest[]) =>
    j<{ created: Todo[] }>(`/api/device/${encodeURIComponent(getDeviceKey())}/requests`, {
      method: "POST",
      body: JSON.stringify({ requests }),
    }),

  run: (todoId: string) =>
    j<{ thread: { messages: { role: string; text: string }[] }; snapshot: Snapshot }>(
      `/api/device/${encodeURIComponent(getDeviceKey())}/run`,
      { method: "POST", body: JSON.stringify({ todoId }) },
    ),

  seed: (content: string, projectId = "") =>
    j<unknown>(`/api/device/${encodeURIComponent(getDeviceKey())}/query`, {
      method: "POST",
      body: JSON.stringify({ kind: "text", content, project_id: projectId }),
    }),

  consultMcp: (name: string) =>
    j<{ ok: boolean }>(`/api/device/${encodeURIComponent(getDeviceKey())}/mcp`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  skills: () => j<{ skills: Skill[] }>("/api/skills"),

  saveSkill: (input: { name: string; description?: string; triggers?: string[] | string; body: string }, id?: string) =>
    j<{ skill: Skill; skills: Skill[] }>(id ? `/api/skills/${encodeURIComponent(id)}` : "/api/skills", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(input),
    }),

  deleteSkill: (id: string) =>
    j<{ ok: boolean; skills: Skill[] }>(`/api/skills/${encodeURIComponent(id)}`, { method: "DELETE" }),

  mcps: () => j<{ servers: McpServerStatus[] }>("/api/mcps"),

  lspServers: () => j<LspServersResp>("/api/lsp"),

  addMcp: (cfg: McpServerInput) =>
    j<{ servers: McpServerStatus[] }>("/api/mcps", { method: "POST", body: JSON.stringify(cfg) }),

  removeMcp: (name: string) =>
    j<{ servers: McpServerStatus[] }>(`/api/mcps/${encodeURIComponent(name)}`, { method: "DELETE" }),

  toggleMcp: (name: string, enabled: boolean) =>
    j<{ servers: McpServerStatus[] }>(`/api/mcps/${encodeURIComponent(name)}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    }),

  ragStatus: () => j<RagStatus>("/api/rag/status"),

  ragGraph: () => j<RagGraph>("/api/rag/graph"),

  ragIndex: () =>
    j<{ started: boolean; progress: RagProgress; status: RagStatus }>("/api/rag/index", { method: "POST" }),

  ragQuery: (text: string, k = 6, project?: string) =>
    j<{ results: RagResult[] }>("/api/rag/query", { method: "POST", body: JSON.stringify({ text, k, project }) }),

  ragAsk: (
    question: string,
    opts: {
      project?: string;
      k?: number;
      onSources: (sources: RagResult[]) => void;
      onToken: (token: string) => void;
      onError?: (message: string) => void;
      signal?: AbortSignal;
    },
  ): Promise<void> =>
    openSse(
      "/api/rag/ask",
      { question, project: opts.project, k: opts.k },
      (ev) => {
        if (ev.sources) opts.onSources(ev.sources);
        if (ev.token) opts.onToken(ev.token);
        if (ev.error) opts.onError?.(ev.error);
      },
      opts.signal,
    ),

  memoryLevels: () => j<{ levels: MemoryLevelRow[] }>("/api/memory/levels"),

  setMemoryLevel: (agent: string, level: MemoryLevel) =>
    j<{ levels: MemoryLevelRow[] }>("/api/memory/levels", {
      method: "PUT",
      body: JSON.stringify({ agent, level }),
    }),

  memoryList: (query = "") =>
    j<{ memories: MemoryEntry[] }>(`/api/memory${query ? `?query=${encodeURIComponent(query)}` : ""}`),

  memoryGet: (id: string) =>
    j<{ memory: MemoryEntry }>(`/api/memory/${encodeURIComponent(id)}`),

  memoryWrite: (text: string, scope: "global" | "project" | "agent" = "global") =>
    j<{ memory: MemoryEntry }>("/api/memory", { method: "POST", body: JSON.stringify({ text, scope }) }),

  memoryDelete: (id: string) => j<{ ok: boolean }>(`/api/memory/${encodeURIComponent(id)}`, { method: "DELETE" }),

  billing: () => j<Billing>("/api/billing"),
  setLicense: (key: string) =>
    j<{ license: License; capabilities: string[]; limits: { plan: string } }>("/api/billing/license", {
      method: "PUT",
      body: JSON.stringify({ key }),
    }),
  clearLicense: () =>
    j<{ license: License; limits: { plan: string } }>("/api/billing/license", { method: "DELETE" }),

  thread: (todoId: string) => j<ThreadDetail>(`/api/threads/${encodeURIComponent(todoId)}`),

  pathInfo: (path: string) => j<PathInfo>(`/api/path?path=${encodeURIComponent(path)}`),
  revealPath: (path: string) =>
    j<{ ok: boolean }>("/api/path/reveal", { method: "POST", body: JSON.stringify({ path }) }),
  openPath: (path: string) =>
    j<{ ok: boolean }>("/api/path/open", { method: "POST", body: JSON.stringify({ path }) }),

  readText: (path: string, projectId?: string) =>
    j<FileText>(
      `/api/fs/file?path=${encodeURIComponent(path)}${projectId ? `&project_id=${encodeURIComponent(projectId)}` : ""}`,
    ),
  writeText: (path: string, text: string, projectId?: string) =>
    j<FileText>("/api/fs/file", {
      method: "PUT",
      body: JSON.stringify({ path, text, project_id: projectId }),
    }),
  refine: (text: string, instruction: string, kind: "markdown" | "code") =>
    j<{ text: string }>("/api/refine", {
      method: "POST",
      body: JSON.stringify({ text, instruction, kind }),
    }),

  workspace: (projectId: string) => j<WorkspaceListing>(`/api/workspace/${encodeURIComponent(projectId)}`),

  revealFile: (projectId: string, path: string) =>
    j<{ ok: boolean }>(`/api/workspace/${encodeURIComponent(projectId)}/reveal`, { method: "POST", body: JSON.stringify({ path }) }),

  openFile: (projectId: string, path: string) =>
    j<{ ok: boolean }>(`/api/workspace/${encodeURIComponent(projectId)}/open`, { method: "POST", body: JSON.stringify({ path }) }),

  auth: () => j<AuthResp>("/api/auth"),

  setAuthConfig: (githubClientId: string) =>
    j<{ providers: AuthProvider[] }>("/api/auth/config", { method: "PUT", body: JSON.stringify({ githubClientId }) }),

  authStart: () => j<DeviceStart>("/api/auth/device/start", { method: "POST" }),

  authPoll: () => j<AuthPoll>("/api/auth/device/poll", { method: "POST" }),

  authOpen: () => j<{ ok: boolean }>("/api/auth/device/open", { method: "POST" }),

  authSignOut: () => j<{ ok: boolean }>("/api/auth/signout", { method: "POST" }),

  googleStart: () => j<{ ok: boolean; url?: string; error?: string }>("/api/auth/google/start", { method: "POST" }),
  /** What the last loopback sign-in actually did, so the app needn't guess. */
  googleResult: () =>
    j<{ status: "idle" | "pending" | "ok" | "error"; at: number; error?: string; account?: Account }>(
      "/api/auth/google/result",
    ),
  /** Which kind of client is configured: desktop (PKCE only) or web (secret). */
  googleCheck: () =>
    j<{ kind: "desktop" | "web" | "broken" | "unknown"; message: string }>("/api/auth/google/check", { method: "POST" }),
  setGoogleConfig: (googleClientId: string, googleClientSecret: string) =>
    j<{ providers: AuthProvider[] }>("/api/auth/config", {
      method: "PUT",
      body: JSON.stringify({ googleClientId, googleClientSecret }),
    }),
  setHandle: (handle: string) =>
    j<{ account: Account }>("/api/auth/handle", { method: "POST", body: JSON.stringify({ handle }) }),

  jobs: () => j<{ jobs: Job[] }>("/api/jobs"),

  /** The engine's live run registry + pause switch. */
  runs: () => j<{ runs: Run[]; paused: boolean }>("/api/runs"),
  startRun: (todoId: string) =>
    j<{ run: Run }>("/api/runs", { method: "POST", body: JSON.stringify({ todoId }) }),
  stopRun: (id: string) =>
    j<{ run: Run }>(`/api/runs/${encodeURIComponent(id)}/stop`, { method: "POST" }),
  control: () => j<ControlState>("/api/control"),
  pauseAll: () => j<{ paused: boolean; stoppedRuns: number; stoppedJobs: number; stoppedAgents: number }>("/api/control/pause", { method: "POST" }),
  resumeAll: () => j<{ paused: boolean }>("/api/control/resume", { method: "POST" }),
  stopAll: () => j<{ ok: boolean; stoppedRuns: number; stoppedJobs: number; stoppedAgents: number }>("/api/control/stop-all", { method: "POST" }),
  stopAllJobs: () => j<{ ok: boolean; stopped: number }>("/api/jobs/stop-all", { method: "POST" }),

  table: () => j<TableResp>("/api/table"),

  mesh: () => j<MeshResp>("/api/mesh"),
  launchAgent: (project_id: string, agent: string) =>
    j<{ run: MeshLaunch }>("/api/mesh/launch", { method: "POST", body: JSON.stringify({ project_id, agent }) }),
  stopAllAgents: () => j<{ ok: boolean; stopped: number }>("/api/mesh/stop", { method: "POST" }),

  startJob: (prompt: string) => j<{ job: Job }>("/api/jobs", { method: "POST", body: JSON.stringify({ prompt }) }),

  stopJob: (id: string) => j<{ job: Job }>(`/api/jobs/${encodeURIComponent(id)}/stop`, { method: "POST" }),

  deleteJob: (id: string) => j<{ ok: boolean }>(`/api/jobs/${encodeURIComponent(id)}`, { method: "DELETE" }),

  plugins: () => j<PluginsResp>("/api/plugins"),

  installPlugin: (id: string) =>
    j<Plugin>("/api/plugins", { method: "POST", body: JSON.stringify({ id }) }),

  setPluginEnabled: (id: string, enabled: boolean) =>
    j<Plugin>(`/api/plugins/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ enabled }) }),

  removePlugin: (id: string) =>
    j<{ ok: boolean }>(`/api/plugins/${encodeURIComponent(id)}`, { method: "DELETE" }),

  presets: () => j<PresetsResp>("/api/presets"),

  setPromptRoot: (root: string) => j<{ root: string }>("/api/presets/root", { method: "PUT", body: JSON.stringify({ root }) }),

  createPreset: (label: string, prompt: string) =>
    j<JobPreset>("/api/presets", { method: "POST", body: JSON.stringify({ label, prompt }) }),

  updatePreset: (id: string, patch: { label?: string; prompt?: string }) =>
    j<JobPreset>(`/api/presets/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(patch) }),

  deletePreset: (id: string) => j<{ ok: boolean }>(`/api/presets/${encodeURIComponent(id)}`, { method: "DELETE" }),

  clearAll: () => j<{ ok: boolean }>("/api/dev/clear", { method: "POST" }),

  streamChat: (
    messages: { role: string; content: string }[],
    opts: { system?: string; numPredict?: number; onToken: (t: string) => void; signal?: AbortSignal },
  ): Promise<void> =>
    openStream(
      { messages, system: opts.system, name: "Typecode", numPredict: opts.numPredict },
      (ev) => {
        if (ev.error) throw new Error(ev.error);
        if (ev.token) opts.onToken(ev.token);
      },
      opts.signal,
    ),

  /** The tool loop: Pip can actually act (create projects/requests, plan, run
   *  agents) and each action streams back as it happens. */
  streamTools: (
    messages: { role: string; content: string }[],
    opts: {
      system?: string;
      automode?: boolean;
      thinking?: number;
      mode?: "talk" | "code" | "plan" | "explain" | "research";
      research?: ResearchConfig;
      conversation?: { id: string; title: string };
      /** Bind the turn to one project. */
      projectId?: string;
      onToken: (t: string) => void;
      onNote?: (text: string) => void;
      onAction: (a: { name?: string; label: string; result?: string; memory?: MemoryEntry; sources?: RagResult[]; integration?: { kind: string; name: string }; images?: string[] }) => void;
      onStatus?: (s: string) => void;
      onThink?: (t: string) => void;
      onCard?: (c: ProjectCard) => void;
      onDiff?: (d: { path: string; before: string; after: string; beforeExists?: boolean }) => void;
      onQuestion?: (q: { id: string; questions: AskQuestion[] }) => void;
      onPermission?: (ask: PermissionAsk) => void;
      onUsage?: (usage: TurnUsage) => void;
      /** Images pasted or dropped with this message, as data URLs. */
      images?: string[];
      onStopped?: () => void;
      signal?: AbortSignal;
    },
  ): Promise<void> =>
    openStream(
      {
        messages,
        system: opts.system,
        tools: true,
        automode: !!opts.automode,
        thinking: opts.thinking,
        mode: opts.mode,
        research: opts.research,
        conversation: opts.conversation,
        projectId: opts.projectId,
        images: opts.images,
        name: "Typecode",
      },
      (ev) => {
        if (ev.error) throw new Error(ev.error);
        if (ev.status) opts.onStatus?.(ev.status);
        if (ev.think) opts.onThink?.(ev.think);
        if (ev.token) opts.onToken(ev.token);
        if (ev.note) opts.onNote?.(ev.note);
        if (ev.card) opts.onCard?.(ev.card);
        if (ev.diff) opts.onDiff?.(ev.diff);
        if (ev.question) opts.onQuestion?.(ev.question);
        if (ev.permission) opts.onPermission?.(ev.permission);
        if (ev.usage) opts.onUsage?.(ev.usage);
        if (ev.stopped) opts.onStopped?.();
        if (ev.action) opts.onAction(ev.action);
      },
      opts.signal,
    ),
};
