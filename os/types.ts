export type TodoState = 'done' | 'timely' | 'overdue';

export interface Todo {
  id: string;
  title: string;
  detail?: string;
  project_id?: string;
  /** Where the finished work should land: a file or folder path. */
  result_path?: string;
  depends_on?: string[];
  estimate?: number;
  slot?: number;
  state: TodoState;
  tested_by?: string;
  /** Interlink: the agent that claimed this task (set on claim). */
  owner?: string;
  claimed_at?: number;
}

export interface ProjectCommands {
  language?: string;
  packageManager?: string;
  install?: string;
  test?: string;
  build?: string;
  lint?: string;
  dev?: string;
  detectedAt?: number;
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
  /** Absolute working directory: a repo worktree or ~/ptype/<slug>. */
  root?: string;
  /** Original repository when this project came from one. */
  repo?: string;
  /** Branch checked out in the worktree. */
  branch?: string;
  /** The project's own commands, detected from its manifests. */
  commands?: ProjectCommands;
}

/** A job preset: a labelled prompt body, appended into the prompt root. */
export interface JobPreset {
  id: string;
  key: string;
  label: string;
  prompt: string;
  ord: number;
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
export type ActionKind = 'read' | 'write' | 'shell' | 'test' | 'search' | 'net' | 'think' | 'voice' | 'ui';

export interface AgentAction {
  id: string;
  kind: ActionKind;
  label: string;
  ts: number;
  /** The tool, e.g. "Read" / "Run" / "Diagnostics" / "Write". */
  tool?: string;
  /** Compact args for the tool line, e.g. "server/actions.ts" or "node x.js". */
  args?: string;
  /** Short result summary, e.g. "18 lines" / "ok" / "2 errors". */
  result?: string;
  /** A think step's elapsed time, in ms. */
  ms?: number;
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

/** One node the model draws for the person: a stack, a panel, a progress bar,
 *  a line of text or a rule. Written by the model as JSON and normalised by
 *  server/elements.ts before it ever reaches the surface. */
export type ElementTone = 'default' | 'accent' | 'ok' | 'warn' | 'err';

export type ElementNode =
  | {
      type: 'stack';
      direction: 'horizontal' | 'vertical';
      gap?: number;
      children: ElementNode[];
    }
  | {
      type: 'panel';
      title?: string;
      subtitle?: string;
      body?: string;
      tone?: ElementTone;
      children?: ElementNode[];
    }
  | {
      type: 'progress';
      label?: string;
      value: number;
      max: number;
      note?: string;
      tone?: ElementTone;
    }
  | {
      type: 'text';
      text: string;
      tone?: ElementTone;
      size?: 'sm' | 'lg';
    }
  | { type: 'divider' };

/** A live surface the agent opens for the person: a terminal it is driving,
 *  or a browser pointed at a localhost/workspace page. */
export interface SurfaceRequest {
  id: string;
  kind: 'terminal' | 'browser' | 'markdown' | 'code' | 'elements';
  label?: string;
  /** Browser target. May be absolute, or an engine-relative /preview/... URL. */
  url?: string;
  /** Absolute path of the file a markdown or code surface shows. */
  path?: string;
  /** The drawn nodes, when kind is "elements". */
  elements?: ElementNode[];
  todo_id?: string;
  project_id?: string;
  ts: number;
}

export type JobStatus = 'queued' | 'running' | 'done' | 'error' | 'stopped';

export interface JobMessage {
  id: string;
  role: 'user' | 'pip' | 'tool' | 'card' | 'diff';
  text: string;
  tool?: string;
  path?: string;
  before?: string;
  after?: string;
  ts: number;
}

/** A background chat: a prompt that runs detached on the engine, so the UI
 *  never blocks and several can run at once. */
export interface Job {
  id: string;
  prompt: string;
  status: JobStatus;
  created_at: number;
  updated_at: number;
  messages: JobMessage[];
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


/** One recorded file write, kept in full so it can be reviewed and rewound. */
export interface ChangeRecord {
  id: string;
  project_id: string;
  todo_id: string;
  path: string;
  before: string;
  after: string;
  before_exists: boolean;
  truncated: boolean;
  ts: number;
}


/** A saved chat conversation, one markdown log per chat in the project. */
export interface ChatRecord {
  id: string;
  project_id: string;
  title: string;
  path: string;
  created_at: number;
  updated_at: number;
}

export interface ChatMessageRecord {
  chat_id: string;
  /** "work" holds a JSON list of the steps taken between a question and its
   *  answer, so the transcript can show what was done and the model can read
   *  it back. */
  role: 'user' | 'assistant' | 'work';
  text: string;
  ts: number;
}


export type ConnectorKind = 'slack' | 'discord' | 'webhook' | 'email';
export type ConnectorEvent = 'run_done' | 'run_error';

export interface EmailConnectorConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  to: string;
  /** Optional IMAP endpoint for read-only mail access. Gmail defaults to
   *  imap.gmail.com:993 from the SMTP host. */
  imapHost?: string;
  imapPort?: number;
  imapSecure?: boolean;
}

export interface ConnectorRecord {
  id: string;
  kind: ConnectorKind;
  name: string;
  url: string;
  enabled: boolean;
  events: ConnectorEvent[];
  config?: EmailConnectorConfig;
  created_at: number;
}
