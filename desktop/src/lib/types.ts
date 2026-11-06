export interface ObsidianIntegration {
  vaultPath: string;
  folder: string;
  enabled: boolean;
}

export interface NotionIntegration {
  parentPageId: string;
  enabled: boolean;
  hasToken: boolean;
}

export interface Integrations {
  obsidian: ObsidianIntegration;
  notion: NotionIntegration;
}

export interface IntegrationExport {
  ok: boolean;
  target: "obsidian" | "notion";
  message: string;
  path?: string;
  url?: string;
}

export type ResearchKind = "academic" | "answer" | "sources";

/** Talk's Research mode settings. academicOnly filters report sources. */
export interface ResearchConfig {
  kind: ResearchKind;
  academicOnly: boolean;
  /** Optional .md path or folder; empty uses ~/ptype/research. */
  outputPath?: string;
}

export interface Todo {
  id: string;
  title: string;
  state: string;
  estimate?: number | null;
  detail?: string | null;
  project_id?: string;
  /** Where the finished work should land: a file or folder path. */
  result_path?: string;
  /** Interlink: task ids this task is blocked on. Ready iff all are done. */
  depends_on?: string[];
  /** Interlink: the agent that claimed this task (set on claim). */
  owner?: string;
  claimed_at?: number;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  code: string;
  git: string;
  todos: Todo[];
  due?: number;
  target_finish?: number;
}

export interface Message {
  id?: string;
  role: string;
  text: string;
  ts?: number;
}

export interface Action {
  id?: string;
  kind: string;
  label: string;
  ts?: number;
  /** The tool, e.g. "Read" / "Run" / "Write". */
  tool?: string;
  /** Compact args, e.g. "server/actions.ts". */
  args?: string;
  /** Short result, e.g. "12 lines" / "ok". */
  result?: string;
  /** A think step's elapsed time, in ms. */
  ms?: number;
}

export interface Thread {
  todo_id: string;
  title: string;
  messages: Message[];
  actions: Action[];
}

export type JobStatus = "queued" | "running" | "done" | "error" | "stopped";

export interface JobMessage {
  id: string;
  role: "user" | "pip" | "tool" | "card" | "diff";
  text: string;
  tool?: string;
  path?: string;
  before?: string;
  after?: string;
  ts: number;
}

/** A background chat: a prompt that runs detached on the engine. */
export interface Job {
  id: string;
  prompt: string;
  status: JobStatus;
  created_at: number;
  updated_at: number;
  messages: JobMessage[];
}

export interface DiffRecord {
  id: string;
  path: string;
  before: string;
  after: string;
  ts: number;
}

export interface ThreadDetail {
  thread: Thread;
  diffs: DiffRecord[];
  /** Where the finished work was copied, when the request named a destination. */
  result_path?: string;
}

export interface WorkspaceFile {
  path: string;
  bytes: number;
  mtime: number;
}

export interface WorkspaceListing {
  dir: string;
  files: WorkspaceFile[];
}

export interface TimelineEvent {
  id: number;
  ts: number;
  kind: string;
  title: string;
  detail?: string;
  project_id?: string;
  todo_id?: string;
}

export interface Snapshot {
  projects: Project[];
  threads: Thread[];
  actions: Record<string, Action[]>;
  events: TimelineEvent[];
  jobs: Job[];
  agents: Agent[];
  handoffs: Handoff[];
  messageEdges: MessageEdge[];
  /** The surface the agent most recently asked the app to show. */
  surface?: SurfaceRequest | null;
}

/** A tab the agent can open: a terminal it is driving, a browser, or a
 *  markdown file the person can edit alongside it. */
export interface SurfaceRequest {
  id: string;
  kind: "terminal" | "browser" | "markdown";
  label?: string;
  url?: string;
  path?: string;
  todo_id?: string;
  project_id?: string;
  ts: number;
}

/** A raw text file for the markdown surface. */
export interface FileText {
  ok: boolean;
  text: string;
  path?: string;
  size?: number;
  mtime?: number;
  output?: string;
}

/** A directed agent→agent message edge (for the mesh arrows). */
export interface MessageEdge {
  from: string;
  to: string;
  count: number;
  last_ts: number;
}

/** A provider→provider handoff: work passed from one provider to another. */
export interface Handoff {
  from_provider: string;
  to_provider: string;
  count: number;
  last_ts: number;
}

/** Tachyon Table — a live key/value topic over the ledger. */
export interface TableTopic {
  topic: string;
  type: "number" | "string" | "boolean" | "string[]";
  value: number | string | boolean | string[];
}

export interface TableResp {
  cursor: number;
  topics: TableTopic[];
}

/** Tachyon launcher: agents you can start, and the ones currently running. */
export interface MeshAgent {
  id: string;
  label: string;
  bin: string;
  dangerous: boolean;
}
export interface MeshLaunch {
  id: string;
  agent: string;
  project_id: string;
  pid: number;
  started_at: number;
}
export interface MeshResp {
  agents: MeshAgent[];
  running: MeshLaunch[];
}

/** An agent connected to the ledger (an MCP client like opencode or Claude Code). */
export interface Agent {
  name: string;
  machine: string;
  kind: string;
  calls: number;
  last_seen: number;
}

export interface ProviderConfig {
  kind: string;
  url: string;
  model: string;
  apiKey?: string;
}

export interface Config {
  kind?: string;
  url?: string;
  model?: string;
  workspace: string;
  mcp: string;
  contextLength: number;
  /** False until the person has picked a model endpoint. */
  configured?: boolean;
}

export interface AskQuestion {
  id: string;
  question: string;
  options: string[];
}

export interface ModelsResp {
  models: string[];
  recommended: string[];
  provider: ProviderConfig;
  contextLength: number;
  configured?: boolean;
}

export interface DeviceInfo {
  key: string;
  projects: number;
  seeds: number;
}

export interface NewRequest {
  project_id: string;
  title: string;
  estimate?: number;
  /** File or folder where the finished work should land. */
  result_path: string;
}

export interface Pip {
  id: string;
  name: string;
  color: string;
  model: string;
  job: string;
  project_id?: string | null;
  created_at: number;
  ord: number;
  /** The provider whose run last deputed this pip (its working group). */
  provider?: string;
}

export interface PathInfo {
  path: string;
  name: string;
  exists: boolean;
  isDir: boolean;
  isFile: boolean;
  bytes: number;
  kind: "file" | "folder" | "missing";
}

/** One controlled task run (the engine's in-memory run registry). */
export type RunStatus = "queued" | "running" | "done" | "error" | "stopped";

export interface Run {
  id: string;
  todo_id: string;
  project_id: string;
  title: string;
  status: RunStatus;
  started_at: number;
  updated_at: number;
  stop_requested: boolean;
  error?: string;
}

export interface ControlState {
  paused: boolean;
  pausedAt?: number;
  runs: Run[];
  activeRuns: number;
  activeJobs: number;
  activeAgents: number;
}

export interface JobPreset {
  id: string;
  key: string;
  label: string;
  prompt: string;
  ord: number;
}

export interface PresetsResp {
  root: string;
  presets: JobPreset[];
  pluginPresets: JobPreset[];
}

export type PluginCategory = "build" | "quality" | "docs" | "git" | "data" | "integration" | "product";

export interface CatalogPlugin {
  id: string;
  name: string;
  mark: string;
  version: string;
  author: string;
  category: PluginCategory;
  description: string;
  preset: string;
  guidance: string;
}

export interface Plugin extends CatalogPlugin {
  source: string;
  enabled: boolean;
  installed_at: number;
}

export interface PluginsResp {
  plugins: Plugin[];
  catalog: CatalogPlugin[];
}

export interface Account {
  provider: string;
  login: string;
  name: string;
  avatar: string;
  email?: string;
  scope: string;
  plan: string;
  since: number;
  /** Public ptype handle, without the leading @. */
  handle?: string;
}

export interface AuthProvider {
  id: string;
  name: string;
  configured: boolean;
}

export interface AuthResp {
  account: Account | null;
  providers: AuthProvider[];
}

export interface DeviceStart {
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}

export interface AuthPoll {
  status: "pending" | "slow_down" | "complete" | "expired" | "denied" | "error";
  interval?: number;
  account?: Account;
  error?: string;
}

export interface ProjectCard {
  id: string;
  title: string;
  description: string;
  done: number;
  total: number;
  git: string;
}

export type Section =
  | "overview"
  | "talk"
  | "requests"
  | "surface"
  | "pips"
  | "plugins"
  | "mcps"
  | "providers"
  | "filesystems"
  | "background"
  | "vector-databases"
  | "rag"
  | "tachyon"
  | "tachyon-ledger"
  | "tachyon-tasks"
  | "tachyon-table"
  | "tachyon-sync";

/** An external MCP server Pip can call (ptype as a client). */
export interface McpServerStatus {
  name: string;
  transport: "stdio" | "http";
  enabled: boolean;
  connected: boolean;
  toolCount: number;
  tools: string[];
  error?: string;
}

/** A language server the engine knows about and whether it is installed. */
export interface LspServerStatus {
  extensions: string[];
  command: string;
  installed: boolean;
}

export interface LspServersResp {
  servers: LspServerStatus[];
  workspace: string;
}

export interface McpServerInput {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  enabled?: boolean;
}

/** Local RAG (real index over the project workspaces). */
export type RagKind = "index" | "source" | "chunk" | "memory";
export interface RagNode {
  id: string;
  label: string;
  kind: RagKind;
  group?: string;
}
export interface RagEdge {
  a: string;
  b: string;
}
export interface RagProgress {
  running: boolean;
  phase: "idle" | "scanning" | "chunking" | "embedding" | "done" | "error";
  done: number;
  total: number;
  startedAt: number | null;
  finishedAt: number | null;
  error?: string;
}
export interface RagStatus {
  chunks: number;
  files: number;
  projects: number;
  model: string;
  embedded: boolean;
  lastIndexed: string | null;
  progress: RagProgress;
}
export interface RagResult {
  path: string;
  rel: string;
  project: string;
  start: number;
  end: number;
  text: string;
  score: number;
  chunkId: string;
}
export interface RagGraph {
  nodes: RagNode[];
  edges: RagEdge[];
  status: RagStatus;
}

/** Memory: what agents remember, with a per-agent access level. */
export type MemoryLevel = "superbot" | "subbot" | "nobot";
export interface MemoryLevelRow {
  agent: string;
  level: MemoryLevel;
}
export interface MemoryEntry {
  id: string;
  scope: "global" | "project" | "agent";
  project_id: string | null;
  agent: string | null;
  kind: string;
  text: string;
  source: string;
  file: string | null;
  conversation_id: string | null;
  conversation_title: string | null;
  pinned: number;
  created_at: number;
  updated_at: number;
}

/** Billing: plans, the offline licence and what it unlocks. */
export interface Plan {
  id: string;
  name: string;
  price: string;
  period: string;
  pips: number;
  plugins: boolean;
  seats?: number;
  featured?: boolean;
  checkout?: string;
}
export interface License {
  present: boolean;
  verified: boolean;
  signed?: boolean;
  expired?: boolean;
  plan?: string;
  sub?: string;
  org?: string;
  seats?: number;
  exp?: number;
  daysLeft?: number;
  error?: string;
}
export interface Billing {
  plans: Plan[];
  license: License;
  capabilities: string[];
  limits: { plan: string; pips: number };
}
