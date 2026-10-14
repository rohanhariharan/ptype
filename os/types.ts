export type TodoState = 'done' | 'timely' | 'overdue';

export interface Todo {
  id: string;
  title: string;
  detail?: string;
  depends_on?: string[];
  estimate?: number;
  slot?: number;
  state: TodoState;
  tested_by?: string;
}

export interface Project {
  id: string;
  title: string;
  /** What the person actually wants — the brief the title is generated from. */
  description?: string;
  /** Short 5-char alphanumeric code for storage and reference. */
  code?: string;
  due: number;
  target_finish: number;
  buffer_hours: number;
  seed_ids: string[];
  todos: Todo[];
  /** Short git hash of the project workspace, if it is a repo. */
  git?: string;
}

export type SeedKind = 'voice' | 'text' | 'link' | 'image';

export interface Seed {
  id: string;
  kind: SeedKind;
  content: string;
  created_at: number;
  project_id?: string;
  intent?: string;
  tags: string[];
}

export interface DeviceEvent {
  project_id: string;
  todo_id: string;
  state: TodoState;
  ts: number;
}

/** A tool call Pip made while working a thread. */
export type ActionKind = 'read' | 'write' | 'shell' | 'test' | 'search' | 'net' | 'think' | 'voice';

export interface AgentAction {
  id: string;
  kind: ActionKind;
  label: string;
  ts: number;
}

export interface ThreadMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  ts: number;
}

/** A thread hangs off one task (todo) and records what Pip did and said. */
export interface Thread {
  id: string;
  todo_id: string;
  title: string;
  messages: ThreadMessage[];
  actions: AgentAction[];
  context_used: number;
  context_limit: number;
}

export type MarkState = 'idle' | 'listening' | 'brainstorming' | 'working';

export type PaletteId =
  | 'rainbow'
  | 'sunset'
  | 'ocean'
  | 'mint'
  | 'grape'
  | 'mono'
  | 'candy'
  | 'forest'
  | 'ember'
  | 'ice'
  | 'sand'
  | 'midnight';

export type EyeStyle =
  | 'pill'
  | 'round'
  | 'dot'
  | 'wide'
  | 'sleepy'
  | 'wink'
  | 'happy'
  | 'star'
  | 'heart'
  | 'angry';

export interface PipAppearance {
  name: string;
  palette: PaletteId;
  eyes: EyeStyle;
}

export type OsState =
  | 'boot'
  | 'wifi'
  | 'homescreen'
  | 'project'
  | 'thread'
  | 'listening'
  | 'capture'
  | 'working'
  | 'agent'
  | 'customize'
  | 'offline';

export interface Progress {
  done: number;
  total: number;
  timely: number;
  overdue: number;
  fraction: number;
  health: number;
}

export function progressOf(project: Project): Progress {
  const total = project.todos.length;
  const done = project.todos.filter((t) => t.state === 'done').length;
  const timely = project.todos.filter((t) => t.state === 'timely').length;
  const overdue = project.todos.filter((t) => t.state === 'overdue').length;
  const open = timely + overdue;
  return {
    done,
    total,
    timely,
    overdue,
    fraction: total === 0 ? 0 : done / total,
    health: open === 0 ? 1 : timely / open,
  };
}
