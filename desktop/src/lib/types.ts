export interface Todo {
  id: string;
  title: string;
  state: string;
  estimate?: number | null;
  detail?: string | null;
  project_id?: string;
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
  role: string;
  text: string;
}

export interface Action {
  kind: string;
  label: string;
}

export interface Thread {
  todo_id: string;
  title: string;
  messages: Message[];
  actions: Action[];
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
}

export interface ModelsResp {
  models: string[];
  recommended: string[];
  provider: ProviderConfig;
  contextLength: number;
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
}

export type Section =
  | "overview"
  | "timeline"
  | "talk"
  | "requests"
  | "mcps"
  | "providers"
  | "filesystems"
  | "agents";
