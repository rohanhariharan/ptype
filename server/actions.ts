import { generateTitle, streamChunks } from './llm';
import { extractToolCall, prose } from './agent';
import * as runs from './runs';
import { depute } from './depute';
import { callMcpTool, mcpTools } from './mcpClient';
import * as memory from './memory';
import * as rag from './rag';
import * as files from './files';
import { projectDir } from './workspace';
import type { Store } from './store';

/**
 * Pip's actions. A small registry the box runs when the model asks for work,
 * shared by the talk/tool loop. Every action returns a short human label so the
 * surface can show the trajectory ("→ created a request ...").
 */
export interface ActionOut {
  label: string;
  result: string;
  stop?: boolean;
  /** A memory this action created — the chat renders it as a paper preview. */
  memory?: memory.Memory;
  /** Workspace passages used for an answer, shown as citations. */
  sources?: rag.RagResult[];
}

type Call = {
  tool?: string;
  description?: string;
  title?: string;
  project_id?: string;
  goal?: string;
  titles?: string[];
  todo_id?: string;
  result_path?: string;
  result_root?: string;
  /** Memory actions. */
  id?: string;
  text?: string;
  scope?: string;
  query?: string;
  kind?: string;
  pinned?: boolean;
  file?: string;
  conversation_id?: string;
  conversation_title?: string;
  /** Filesystem actions. */
  path?: string;
  content?: string;
  cmd?: string;
  offset?: number;
  limit?: number;
  /** Arguments for an external MCP tool (`mcp__<server>__<tool>`). */
  args?: Record<string, unknown>;
};

/** Tools that change the ledger or run work — as opposed to just showing it. */
const WORK_TOOLS = new Set(['create_project', 'create_request', 'plan', 'run_task']);

/** Read-only tools whose result is the answer. After one of these the model
 *  must talk to the person, not reach for another action. This is what stops a
 *  digest from turning into "start the next request". */
const ANSWER_AFTER = new Set(['digest', 'show_project', 'show_projects', 'search_workspace']);

/** The project created most recently in this session — new requests/plans fall
 *  back to it (not the oldest project, which is how work got misfiled before). */
let lastProjectId = '';

/** An explicit reference must resolve; a *missing* one falls back to the project
 *  just created, then the newest project. */
function pickProject(store: Store, ref?: string) {
  if (ref && ref.trim()) return store.resolveProject(ref);
  if (lastProjectId) return store.projects().find((p) => p.id === lastProjectId);
  const all = store.projects();
  return all[all.length - 1];
}

/** Relative filesystem paths may be anchored to a project's workspace. */
function projectBase(store: Store, ref?: string): string | undefined {
  if (!ref || !ref.trim()) return undefined;
  const p = store.resolveProject(ref);
  return p ? projectDir(p.title) : undefined;
}

export async function callAction(
  store: Store,
  call: Call,
  automode: boolean,
  emit?: (ev: ToolEvent) => void,
  signal?: AbortSignal,
): Promise<ActionOut> {
  if (signal?.aborted) return { label: 'stopped', result: 'stopped before the action ran' };
  const card = (id: string): ProjectCardData | null => {
    const p = pickProject(store, id);
    if (!p) return null;
    return {
      id: p.id,
      title: p.title,
      description: p.description ?? '',
      done: p.todos.filter((t) => t.state === 'done').length,
      total: p.todos.length,
      git: p.git ?? '',
    };
  };
  // External MCP tools are namespaced `mcp__<server>__<tool>` — route them to
  // the client bridge rather than the built-in action switch.
  if (call.tool?.startsWith('mcp__')) {
    try {
      const result = await callMcpTool(call.tool, call.args ?? {});
      return { label: `called ${call.tool.replace(/^mcp__/, '').replace(/__/g, ' · ')}`, result: result.slice(0, 6000) };
    } catch (err) {
      return { label: `${call.tool} failed`, result: `error: ${(err as Error).message}` };
    }
  }
  switch (call.tool) {
    case 'create_project': {
      const desc = (call.description ?? call.title ?? '').trim();
      if (!desc) return { label: 'skipped an empty project', result: 'no-op' };
      const title = await generateTitle(desc, signal);
      // Don't create a duplicate project with the same title — reuse the existing one.
      const existing = store.projects().find((p) => p.title.trim().toLowerCase() === title.trim().toLowerCase());
      if (existing) {
        lastProjectId = existing.id;
        return { label: `“${existing.title}” already exists`, result: `project ${existing.id}` };
      }
      const p = store.createProject(title, desc, 48, 10, 'dev-demo');
      lastProjectId = p.id;
      return { label: `created a project “${p.title}”`, result: `project ${p.id}` };
    }
    case 'create_request': {
      const title = (call.title ?? '').trim();
      if (!title) return { label: 'skipped an empty request', result: 'no-op' };
      const p = pickProject(store, call.project_id);
      if (!p) {
        return {
          label: call.project_id ? `no project matches “${call.project_id}” — nothing filed` : 'no project to file into',
          result: `no-op. valid project ids: ${store.projects().map((x) => x.id).join(', ') || '(none)'}`,
        };
      }
      const resultPath = (call.result_path ?? '').trim();
      if (!resultPath) {
        return {
          label: `needs a result path for “${title}”`,
          result: 'no-op: result_path required; ask the person for a file or folder path before filing it',
        };
      }
      const t = store.createRequest(p.id, title, undefined, resultPath);
      return { label: `created a request “${title}” in “${p.title}”`, result: `request ${t.id} → ${resultPath}` };
    }
    case 'plan': {
      const p = pickProject(store, call.project_id);
      if (!p) {
        return {
          label: call.project_id ? `no project matches “${call.project_id}” — nothing planned` : 'no project to plan into',
          result: `no-op. valid project ids: ${store.projects().map((x) => x.id).join(', ') || '(none)'}`,
        };
      }
      const titles = (Array.isArray(call.titles) ? call.titles : [])
        .map((t) => String(t).trim())
        .filter(Boolean)
        .slice(0, 5);
      const resultRoot = (call.result_root ?? '').trim() || projectDir(p.title);
      for (const t of titles) store.createRequest(p.id, t, undefined, resultRoot);
      const g = call.goal ? ` for “${call.goal}”` : '';
      return { label: `planned ${titles.length} step${titles.length === 1 ? '' : 's'}${g} in “${p.title}”`, result: `${titles.length} requests` };
    }
    case 'run_task': {
      const p = pickProject(store, call.project_id);
      if (!p) {
        return {
          label: call.project_id ? `no project matches “${call.project_id}” — nothing run` : 'nothing to run',
          result: `no-op. valid project ids: ${store.projects().map((x) => x.id).join(', ') || '(none)'}`,
        };
      }
      let todo = call.todo_id ? p.todos.find((t) => t.id === call.todo_id) : undefined;
      const want = (call.title ?? '').trim().toLowerCase();
      if (!todo && want) todo = p.todos.find((t) => t.title.toLowerCase() === want);
      if (!todo && (call.title ?? '').trim()) {
        const resultPath = (call.result_path ?? '').trim();
        if (!resultPath) return { label: 'needs a result path', result: 'no-op: result_path required before creating and running a request' };
        todo = store.createRequest(p.id, call.title!.trim(), undefined, resultPath);
      }
      if (!todo) todo = p.todos.find((t) => t.state !== 'done');
      if (!todo) return { label: 'nothing to run', result: 'no-op' };
      if (!automode) {
        return { label: `asked to start “${todo.title}” — confirm to run it`, result: `not run (needs confirmation); request ${todo.id}`, stop: true };
      }
      if (signal?.aborted) return { label: 'stopped before starting', result: 'stopped by the person' };
      const started = runs.startRun(store, todo.id, { emit });
      // Talk's Stop button aborts the turn. It must also stop the agent this
      // turn just started, otherwise the card keeps working in the background.
      const stopRun = () => runs.stop(started.run.id);
      signal?.addEventListener('abort', stopRun, { once: true });
      try {
        await started.done;
      } finally {
        signal?.removeEventListener('abort', stopRun);
      }
      const finished = runs.get(started.run.id);
      if (finished?.status === 'error') throw new Error(finished.error ?? 'run failed');
      if (finished?.status === 'stopped' || signal?.aborted) {
        return { label: `stopped “${todo.title}”`, result: 'stopped by the person' };
      }
      return { label: `ran an agent on “${todo.title}”`, result: `task ${todo.id} finished` };
    }
    case 'memory_create': {
      const text = (call.text ?? '').trim();
      if (!text) return { label: 'skipped an empty memory', result: 'no-op' };
      const p = call.project_id
        ? pickProject(store, call.project_id)
        : call.scope === 'project'
          ? pickProject(store)
          : undefined;
      const m = memory.create(store, 'pip', {
        text,
        scope: call.scope,
        project_id: p?.id,
        kind: call.kind,
        file: call.file,
        conversation_id: call.conversation_id,
        conversation_title: call.conversation_title,
      });
      return {
        label: `remembered “${text.slice(0, 60)}”`,
        result: `memory ${m.id} (${m.file ?? 'no file'})`,
        memory: m,
      };
    }
    case 'memory_read': {
      const rows = memory.recall(store, 'pip', {
        query: call.query,
        scope: call.scope,
        project_id: call.project_id,
        limit: 20,
      });
      if (!rows.length) return { label: 'nothing remembered', result: 'no memories' };
      return {
        label: `recalled ${rows.length} memor${rows.length === 1 ? 'y' : 'ies'}`,
        result: rows.map((m) => `${m.id} [${m.scope}] ${m.text}`).join('\n'),
      };
    }
    case 'memory_write': {
      if (!call.id) return { label: 'no memory id', result: 'no-op' };
      const m = memory.update(store, call.id, {
        text: call.text,
        kind: call.kind,
        pinned: call.pinned,
        file: call.file,
      });
      return m ? { label: `updated ${m.id}`, result: m.text } : { label: 'memory not found', result: 'no-op' };
    }
    case 'memory_delete': {
      if (!call.id) return { label: 'no memory id', result: 'no-op' };
      const ok = memory.forget(store, call.id);
      return { label: ok ? `forgot ${call.id}` : 'memory not found', result: ok ? 'deleted' : 'no-op' };
    }
    case 'list_dir': {
      const base = projectBase(store, call.project_id);
      const r = files.listDir(call.path ?? '.', base);
      return { label: `${r.ok ? 'listed' : 'could not list'} ${call.path ?? '.'}`, result: r.output };
    }
    case 'read_file': {
      const base = projectBase(store, call.project_id);
      const r = await files.readFile(call.path ?? '', base, call.offset, call.limit);
      return {
        label: `${r.ok ? 'read' : 'could not read'} ${call.path ?? ''}`,
        result: r.output,
      };
    }
    case 'run': {
      const base = projectBase(store, call.project_id);
      const r = files.runCommand(call.cmd, call.path, base);
      return { label: `${r.ok ? 'ran' : 'command failed'}: ${String(call.cmd ?? '').slice(0, 80)}`, result: r.output };
    }
    case 'write_file': {
      const base = projectBase(store, call.project_id);
      const r = files.writeFile(call.path ?? '', call.content, base);
      if (r.ok && r.before !== r.after && r.path) {
        emit?.({ diff: { path: r.path, before: r.before ?? '', after: r.after ?? '' } });
      }
      return {
        label: `${r.ok ? 'wrote' : 'could not write'} ${call.path ?? ''}`,
        result: r.output,
      };
    }
    case 'search_workspace': {
      const query = (call.query ?? call.text ?? '').trim();
      if (!query) return { label: 'needs a search query', result: 'no-op' };
      const rows = await rag.query(store, query, 6, call.project_id ? pickProject(store, call.project_id)?.title : undefined);
      if (!rows.length) return { label: `nothing in the workspace matched “${query.slice(0, 50)}”`, result: 'no passages' };
      return {
        label: `searched the workspace for “${query.slice(0, 50)}”`,
        result: rows
          .map((r, i) => `[${i + 1}] ${r.project} · ${r.rel}:${r.start}-${r.end}\n${r.text.slice(0, 1600)}`)
          .join('\n\n'),
        sources: rows,
      };
    }
    case 'digest': {
      const snap = store.snapshot();
      const now = Date.now();
      const activeRuns = runs.active();
      const runningJobs = snap.jobs.filter((j) => j.status === 'running' || j.status === 'queued');
      const open = snap.projects.flatMap((p) =>
        p.todos
          .filter((t) => t.state !== 'done')
          .map((t) => `${p.title} · ${t.title}${t.result_path ? ` → ${t.result_path}` : ''}`),
      );
      const recent = snap.events
        .slice()
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 10)
        .map((e) => {
          const mins = Math.max(0, Math.round((now - e.ts) / 60000));
          const ago = mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
          return `${ago} · ${e.title}${e.detail ? ` (${e.detail.slice(0, 120)})` : ''}`;
        });
      const lines = [
        `${snap.projects.length} project${snap.projects.length === 1 ? '' : 's'}, ${open.length} open request${open.length === 1 ? '' : 's'}.`,
        activeRuns.length || runningJobs.length
          ? `Running: ${activeRuns.map((r) => r.title).join(', ') || 'no runs'}; ${runningJobs.length} background job${runningJobs.length === 1 ? '' : 's'}.`
          : 'Nothing is running right now.',
        open.length ? `Open work:\n${open.slice(0, 8).map((x) => `- ${x}`).join('\n')}` : 'No open requests.',
        recent.length ? `Recent:\n${recent.map((x) => `- ${x}`).join('\n')}` : 'No recent activity.',
      ];
      return { label: 'read the standup', result: lines.join('\n') };
    }
    case 'show_project': {
      const data = card(String(call.project_id ?? ''));
      if (!data) return { label: 'no project to show', result: 'no-op' };
      emit?.({ card: data });
      return { label: `showed “${data.title}”`, result: `project ${data.id}` };
    }
    case 'show_projects': {
      const ps = store.projects();
      for (const p of ps) {
        emit?.({
          card: {
            id: p.id,
            title: p.title,
            description: p.description ?? '',
            done: p.todos.filter((t) => t.state === 'done').length,
            total: p.todos.length,
            git: p.git ?? '',
          },
        });
      }
      return { label: `showed ${ps.length} project${ps.length === 1 ? '' : 's'}`, result: `${ps.length} projects` };
    }
    default:
      return { label: `unknown tool ${String(call.tool)}`, result: 'error' };
  }
}

export const TOOL_INSTRUCTION = `

You can ACT, not only talk. Every reply is exactly one of two modes:

ACTION MODE — the person asked you to create, file, plan, run, show, read, explore or write something.
  Reply with ONE JSON object on its own line and NOTHING else: no prose, no markdown fence, no second object.
  The surface runs it and sends the result back; then you either act again or answer.
  ACTION rules win over every style instruction above about being brief, closing naturally, or answering in two or three sentences.

TALK MODE — a greeting, an opinion, small talk, or a question that needs no tool.
  Reply in one or two short sentences of plain prose. No JSON.

Tool contract. Required fields are marked. Use only these names and fields; never invent a tool.
- create_project: {"tool":"create_project","description":"<required: what it is, who it is for, what done looks like, intended stack>"}
  The surface derives the name from description and returns a project id. Use that exact id in every later call.
- create_request: {"tool":"create_request","project_id":"<required>","title":"<required>","result_path":"<required: file or folder where the finished work lands>"}
  If the person has not named a destination, ask before calling. Never invent one.
- plan: {"tool":"plan","project_id":"<required>","titles":["<2-5 concrete steps>"],"goal":"<optional>","result_root":"<optional: defaults to the project folder>"}
  project_id and titles are required. goal and result_root are optional. Never omit project_id.
- run_task: {"tool":"run_task","project_id":"<required>","title":"<optional existing request title>","result_path":"<required only if that title is new>","todo_id":"<optional exact request id>"}
  Use for run / start / finish / complete / do / work on. With no title or todo_id it starts the first open request in that project. Never answer a run request with plan or create_request.
- show_project: {"tool":"show_project","project_id":"<required>"}
- show_projects: {"tool":"show_projects"}
- digest: {"tool":"digest"}
- search_workspace: {"tool":"search_workspace","query":"<required>"}
- list_dir: {"tool":"list_dir","path":"<required>"}
- read_file: {"tool":"read_file","path":"<required>"}
- write_file: {"tool":"write_file","path":"<required>","content":"<required>","project_id":"<optional: makes path relative to that project>"}
- run: {"tool":"run","cmd":"<required>","path":"<optional working directory>"}
- memory_create: {"tool":"memory_create","text":"<required markdown>","scope":"global|project|agent","project_id":"<required when scope is project>","file":"<optional short name>"}
- memory_read: {"tool":"memory_read","query":"<required>"}
- memory_write: {"tool":"memory_write","id":"<required>","text":"<required>"}
- memory_delete: {"tool":"memory_delete","id":"<required>"}

Memory rules:
- One note per memory_create call. If they ask you to remember several separate things, make several calls, one per reply.
- If the fact belongs to a project, use "scope":"project" and pass that project's exact id as "project_id"; otherwise use "scope":"global".
- Give it a short readable "file" name ("auth-decisions", "launch-date"). The text may be markdown.

File rules:
- You DO have filesystem access: list_dir, read_file, write_file and run. Never say you cannot read, write or run commands.
- Paths may be absolute or start with "~/". A relative path resolves from the home directory, unless you pass a project_id, in which case it resolves inside that project's workspace.
- Reading, listing and non-destructive shell commands are allowed. Explore before you write: list the directory, read the relevant files, then draft.
- Use run for find/grep/ls/wc and similar inspection. The shell starts in ~ unless you pass "path". Quote paths with spaces. Never run sudo or destructive commands.
- read_file extracts text from PDFs automatically; do not say you cannot read a PDF.
- NEVER write, create, edit or delete a file unless the user explicitly asks for that. If they say "do NOT change any files", only list_dir and read_file.
- Do not use create_project or create_request to write a document. Writing a file is write_file.
- For "write an md about <directory>" that is not an existing project: list_dir/read_file the directory, then write_file a new .md (for example ~/<directory>-summary.md). Do not modify files inside it.
- When you write inside a project, pass that project's exact id as project_id and a relative path.
- After a write result, your next reply is one short sentence with the path.

Action rules:
- One action per reply. If the person asked for several things, do them one at a time across replies, waiting for each result.
- Do not put prose in the same reply as the JSON action. After a tool result, answer in prose only when no further action is needed.
- Use only project ids from the state above. If the state has no project, create one first.
- The result of create_project contains the new id; copy it exactly into every follow-up call in the same turn.
- "plan" takes 2-5 short, concrete titles. A request title names the work, not the project.
- When a tool result says no-op or explains an error, read it and correct the next call instead of repeating the same call.
- Never claim you created, filed, planned, ran, read or wrote anything unless you actually emitted that action.`;


/** TOOL_INSTRUCTION plus any external MCP tools Pip can call. */
export async function toolInstruction(): Promise<string> {
  let tools: Awaited<ReturnType<typeof mcpTools>> = [];
  try {
    tools = await mcpTools();
  } catch {
    return TOOL_INSTRUCTION;
  }
  if (!tools.length) return TOOL_INSTRUCTION;
  const lines = tools.map((t) => {
    const desc = (t.description ?? '').split('\n')[0].slice(0, 200);
    const schema = t.inputSchema ? ` args: ${JSON.stringify(t.inputSchema).slice(0, 600)}` : '';
    return `- {"tool":"${t.namespaced}","args":{...}} — ${desc}${schema}`;
  });
  return `${TOOL_INSTRUCTION}

External MCP tools are available too. Call one only when the user's request needs that capability; its "args" must match the schema:
${lines.join('\n')}`;
}

/** Strong "go do the work" intent — used to force run_task when the model
 * reaches for a plan/create instead. */
export function runIntent(prompt: string): boolean {
  const raw = (prompt || '').trim();
  if (!raw) return false;
  // A question is never a command to run — "What should I work on next?".
  if (/\?\s*$/.test(raw)) return false;
  if (/^(what|which|who|whom|where|when|why|how|should|can|could|would|do|does|did|is|are|am)\b/i.test(raw)) return false;
  const p = raw.toLowerCase();
  return /\b(run|start|kick ?off|finish|complete|execute|carry out|get (it|that|them) done|do (it|that|this|the rest|the remaining)|work on|go ahead)\b/.test(p)
    && !/\b(plan|break down|breakdown)\b/.test(p);
}

function* chunk(s: string) {
  for (const w of s.split(/(\s+)/)) if (w) yield w;
}

/** A final prose turn after the tool loop. The model is explicitly told not to
 *  call another tool, and a fallback guarantees the person never gets a card
 *  or a tool line with silence underneath it. */
async function* finalAnswer(
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  system: string,
  model: string | undefined,
  signal: AbortSignal | undefined,
  fallback: string,
  hint: string,
  thinking?: number,
): AsyncGenerator<ToolEvent> {
  if (signal?.aborted) {
    yield { stopped: true };
    return;
  }
  let reply = '';
  try {
    for await (const c of streamChunks({
      prompt: '',
      system,
      messages: [...history, { role: 'user', content: hint }],
      uncapped: true,
      model,
      signal,
      thinking,
    })) {
      if (c.think) yield { think: c.think };
      if (c.token) reply += c.token;
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      yield { stopped: true };
      return;
    }
    yield { error: (err as Error).message };
    return;
  }
  const text = (extractToolCall(reply) ? prose(reply) : reply).trim() || fallback.trim() || 'Done.';
  for (const piece of chunk(text)) yield { token: piece };
}

export interface ProjectCardData {
  id: string;
  title: string;
  description: string;
  done: number;
  total: number;
  git: string;
}

export interface ToolEvent {
  token?: string;
  action?: { name?: string; label: string; memory?: memory.Memory; sources?: rag.RagResult[] };
  /** A phase label for the surface (e.g. "deputing a pip" instead of "thinking"). */
  status?: string;
  /** Hidden reasoning / the deputation's rationale — shown as ghost text. */
  think?: string;
  /** A project the surface should render as a card. */
  card?: ProjectCardData;
  /** A file write, streamed live so the surface can render a diff. */
  diff?: { path: string; before: string; after: string };
  /** The person pressed Stop (or the run was stopped). */
  stopped?: boolean;
  error?: string;
}

/** The tool loop: model → optional action → repeat → final prose. Streams both
 * prose tokens and action events so a surface can show the trajectory live. */
export async function* toolStream(
  store: Store,
  input: {
    prompt?: string;
    system?: string;
    messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    automode?: boolean;
    conversation?: { id?: string; title?: string };
    /** Aborted by the surface's Stop button or by a stopped run. */
    signal?: AbortSignal;
    /** 0..4 — local prompt injection or provider-native reasoning. */
    thinking?: number;
  },
): AsyncGenerator<ToolEvent> {
  const history = input.messages?.length ? [...input.messages] : [{ role: 'user' as const, content: input.prompt ?? '' }];
  const instruction = await toolInstruction();
  const system = input.system ? `${input.system}${instruction}` : instruction;
  const answerSystem = input.system ?? system;
  const ask = input.prompt ?? input.messages?.at(-1)?.content ?? '';
  const digestIntent = /\b(digest|standup|stand-up)\b/i.test(ask);
  const forceRun = !digestIntent && runIntent(ask);
  const aborted = () => input.signal?.aborted === true;
  let ranTask = false;
  let deputed = false;
  const seen = new Set<string>();
  const actionLabels: string[] = [];
  let mustAnswer = false;

  // "@Name" in the message hands the turn to that pip — its model and objective.
  const mentionedPip = (() => {
    const text = input.prompt ?? input.messages?.at(-1)?.content ?? '';
    const m = /(?:^|\s)@([\w-]+)/.exec(text);
    if (!m) return null;
    return store.pips().find((p) => p.name.toLowerCase() === m[1].toLowerCase()) ?? null;
  })();
  let announcedMention = false;

  for (let step = 0; step < 12; step++) {
    if (aborted()) {
      yield { stopped: true };
      return;
    }
    if (mentionedPip && !announcedMention) {
      announcedMention = true;
      yield { action: { name: 'mention', label: `handing off to ${mentionedPip.name}` } };
      yield { status: 'thinking' };
    }
    const callSystem = mentionedPip
      ? `${store.renderJobPrompt(mentionedPip.job, { file: mentionedPip.project_id ?? 'the workspace', hash: mentionedPip.id })}\n\n${system}`
      : system;
    let reply = '';
    try {
      for await (const c of streamChunks({ prompt: input.prompt ?? '', system: callSystem, messages: history, uncapped: true, model: mentionedPip?.model || undefined, signal: input.signal, thinking: input.thinking })) {
        if (c.think) yield { think: c.think };
        if (c.token) reply += c.token;
      }
    } catch (err) {
      if (aborted() || (err instanceof DOMException && err.name === 'AbortError')) {
        yield { stopped: true };
        return;
      }
      yield { error: (err as Error).message };
      return;
    }
    if (aborted()) {
      yield { stopped: true };
      return;
    }
    reply = reply.trim();
    let call = extractToolCall(reply);
    let forced = false;
    // A standup is read-only. If the model reaches for an action anyway, swap
    // it for the digest tool rather than starting work the person did not ask
    // for.
    if (digestIntent && call && WORK_TOOLS.has(call.tool ?? '')) {
      call = { tool: 'digest' } as typeof call;
    }
    // After a digest or a project card the only correct next move is prose.
    // If the model reaches for another tool, ask it once more with tools closed.
    if (mustAnswer) {
      if (!call) {
        const text = reply.trim();
        if (text) {
          for (const piece of chunk(text)) yield { token: piece };
        } else if (actionLabels.length) {
          // The search result is already in history. A tool-heavy reasoning turn
          // can exhaust the thinking budget, so finish without native thinking.
          yield { status: 'writing the answer' };
          yield* finalAnswer(
            history,
            mentionedPip
              ? `${store.renderJobPrompt(mentionedPip.job, { file: mentionedPip.project_id ?? 'the workspace', hash: mentionedPip.id })}\n\n${input.system ?? ''}`
              : answerSystem,
            mentionedPip?.model || undefined,
            input.signal,
            `Done — ${actionLabels.slice(-3).join('; ')}.`,
            'The retrieved passages are above. Answer the person now in two or three short sentences, citing the passage numbers. Reply in plain prose only, no JSON and no tool calls.',
            undefined,
          );
        }
        return;
      }
      history.push({ role: 'assistant', content: reply });
      yield { status: 'writing the answer' };
      yield* finalAnswer(
        history,
        mentionedPip
          ? `${store.renderJobPrompt(mentionedPip.job, { file: mentionedPip.project_id ?? 'the workspace', hash: mentionedPip.id })}\n\n${input.system ?? ''}`
          : answerSystem,
        mentionedPip?.model || undefined,
        input.signal,
        actionLabels.length ? `Done — ${actionLabels.slice(-3).join('; ')}.` : 'Done.',
        'Do not call another tool. Answer the person now in two or three short, natural sentences about what the result means and what is next. Reply in plain prose only, no JSON.',
        undefined,
      );
      return;
    }
    // hard bias: if they clearly asked to run the work, don't accept a plan/create
    if (forceRun && !ranTask && (!call || call.tool !== 'run_task')) {
      call = { tool: 'run_task' } as typeof call;
      forced = true;
    }
    // A memory is always anchored to the conversation that asked for it.
    if (call?.tool === 'memory_create' && input.conversation) {
      call = {
        ...call,
        conversation_id: input.conversation.id,
        conversation_title: input.conversation.title,
      } as typeof call;
    }
    if (!call) {
      const text = reply.trim();
      if (text) {
        for (const piece of chunk(text)) yield { token: piece };
      } else if (actionLabels.length) {
        for (const piece of chunk(`Done — ${actionLabels.slice(-3).join('; ')}.`)) yield { token: piece };
      }
      return;
    }
    if (!forced) {
      const before = prose(reply);
      if (before) for (const piece of chunk(before)) yield { token: piece };
    }
    // The model sometimes re-issues the same call inside the "keep going" loop.
    // Don't repeat the work, but don't leave the turn silent either: ask for the
    // final prose answer with tools explicitly disabled.
    const sig = `${call.tool}:${JSON.stringify(call)}`;
    if (seen.has(sig)) {
      history.push({ role: 'assistant', content: reply });
      yield { status: 'writing the answer' };
      yield* finalAnswer(
        history,
        mentionedPip
          ? `${store.renderJobPrompt(mentionedPip.job, { file: mentionedPip.project_id ?? 'the workspace', hash: mentionedPip.id })}\n\n${input.system ?? ''}`
          : answerSystem,
        mentionedPip?.model || undefined,
        input.signal,
        actionLabels.length ? `Done — ${actionLabels.slice(-3).join('; ')}.` : 'Done.',
        'You already ran that tool. Do not call a tool again. Reply to the person now in two or three short, natural sentences about what happened and what is next. Reply in plain prose only, no JSON.',
        undefined,
      );
      return;
    }
    seen.add(sig);
    // Depute the pips the first time this turn is actually about to do work —
    // never for plain chat or a read-only "show".
    if (!deputed && WORK_TOOLS.has(call.tool ?? '')) {
      deputed = true;
      const team = depute(store.pips(), store.presets());
      if (team.deputies.length) {
        yield { status: 'deputing a pip' };
        yield { think: `consulting the pips for “${(input.prompt ?? input.messages?.at(-1)?.content ?? '').slice(0, 80)}”…\n` };
        for (const d of team.deputies) yield { think: `· ${d.pip.name} → ${d.role} — ${d.reason}\n` };
        await new Promise((r) => setTimeout(r, 650));
        for (const d of team.deputies) yield { action: { name: 'depute', label: `${d.pip.name} · ${d.role}` } };
        yield { status: 'thinking' };
      }
    }
    // tell the surface an agent is starting, before the (long) run
    if (call.tool === 'run_task' && input.automode) {
      yield { action: { name: 'run_task', label: 'starting an agent — this can take a minute' } };
    }
    history.push({ role: 'assistant', content: reply });
    // Run the action, draining any live events (file diffs) it emits as it goes.
    const buf: ToolEvent[] = [];
    let done = false;
    const running = callAction(store, call as Call, !!input.automode, (ev) => buf.push(ev as ToolEvent), input.signal).then(
      (o) => {
        done = true;
        return o;
      },
      (err) => {
        done = true;
        throw err;
      },
    );
    while (!done || buf.length) {
      while (buf.length) yield buf.shift() as ToolEvent;
      if (!done) await new Promise((r) => setTimeout(r, 40));
    }
    const out = await running;
    if (aborted()) {
      yield { stopped: true };
      return;
    }
    if (call.tool === 'run_task') ranTask = true;
    if (ANSWER_AFTER.has(call.tool ?? '')) mustAnswer = true;
    actionLabels.push(out.label);
    yield { action: { name: call.tool, label: out.label, memory: out.memory, sources: out.sources } };
    if (out.stop) {
      for (const piece of chunk('Want me to start it? Turn on automode (or say go) and I will.')) yield { token: piece };
      return;
    }
    // Loop: hand the result back so the model takes the NEXT step — several
    // commands run in one turn — or wraps up in prose when the work is done.
    // Cards and digests are not terminal: the person should always hear Pip
    // say what the result means.
    history.push({
      role: 'user',
      content: mustAnswer
        ? `(${call.tool} -> ${out.result}) Now answer the person in two or three short, natural sentences about what this means. Do not call another tool.`
        : `(${call.tool} -> ${out.result}) Take the next step if there is one. When the work is done, reply to the person in two or three short, natural sentences about what changed and what is next. No JSON if you are done.`,
    });
  }
  yield { status: 'wrapping up' };
  yield* finalAnswer(
    history,
    answerSystem,
    mentionedPip?.model || undefined,
    input.signal,
    actionLabels.length ? `Done — ${actionLabels.slice(-3).join('; ')}.` : 'Done.',
    'Stop calling tools now. Give the person a short, natural summary in two or three sentences: what happened, what changed, and what needs them next. Reply in plain prose only, no JSON.',
    undefined,
  );
}
