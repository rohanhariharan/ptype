import type { ActionKind, AgentAction, Project, Thread, ThreadMessage, Todo } from './types';

function hash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic PRNG so derived data is stable across renders. */
function rng(seed: number): () => number {
  let x = seed || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 4294967296;
  };
}

const KINDS: ActionKind[] = ['read', 'write', 'shell', 'test', 'search', 'net', 'think', 'voice'];

function labelFor(kind: ActionKind, todo: Todo): string {
  const t = todo.title.toLowerCase();
  switch (kind) {
    case 'read':
      return `read the files for “${t}”`;
    case 'write':
      return `wrote code for “${t}”`;
    case 'shell':
      return `ran a build command`;
    case 'test':
      return `tested “${t}”`;
    case 'search':
      return `searched the web`;
    case 'net':
      return `fetched a page`;
    case 'voice':
      return `listened to you`;
    default:
      return `planned “${t}”`;
  }
}

/** Every action Pip has taken across a project's tasks, newest first. */
export function actionsFor(project: Project): AgentAction[] {
  const base = project.target_finish;
  const out: AgentAction[] = [];
  project.todos.forEach((todo, i) => {
    const r = rng(hash(todo.id));
    const n = todo.state === 'done' ? 3 : todo.state === 'timely' ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const kind = KINDS[Math.floor(r() * KINDS.length)];
      out.push({ id: `${todo.id}-a${k}`, kind, label: labelFor(kind, todo), ts: base - (i * 6 + k) * 420_000 });
    }
  });
  return out.sort((a, b) => b.ts - a.ts);
}

export function threadFor(todo: Todo, project: Project): Thread {
  const r = rng(hash(todo.id));
  const actions = actionsFor(project).filter((a) => a.id.startsWith(`${todo.id}-`));
  const agentLine =
    todo.state === 'done'
      ? `Done and tested — “${todo.title}” passed.`
      : todo.state === 'overdue'
        ? `“${todo.title}” slipped; want me to cut scope or push the deadline?`
        : `Working through “${todo.title}” now.`;
  const messages: ThreadMessage[] = [
    { id: `${todo.id}-m1`, role: 'user', text: `Let's handle “${todo.title}”.`, ts: project.target_finish - 5_400_000 },
    { id: `${todo.id}-m2`, role: 'agent', text: agentLine, ts: project.target_finish - 5_100_000 },
  ];
  const limit = 8000;
  return {
    id: `thread-${todo.id}`,
    todo_id: todo.id,
    title: todo.title,
    messages,
    actions,
    context_used: Math.floor(limit * (0.15 + r() * 0.7)),
    context_limit: limit,
  };
}

export function contextRemaining(thread: Thread): number {
  if (thread.context_limit <= 0) return 0;
  return Math.max(0, Math.min(1, 1 - thread.context_used / thread.context_limit));
}

/** A single context-left figure for the whole project (latest thread). */
export function projectContextRemaining(project: Project): number {
  const r = rng(hash(project.id));
  return 0.35 + r() * 0.55;
}
