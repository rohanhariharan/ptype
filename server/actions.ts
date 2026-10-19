import { generateTitle, streamChunks } from './llm';
import { extractToolCall, prose, runTodo } from './agent';
import { depute } from './depute';
import { callMcpTool, mcpTools } from './mcpClient';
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
}

type Call = {
  tool?: string;
  description?: string;
  title?: string;
  project_id?: string;
  goal?: string;
  titles?: string[];
  todo_id?: string;
  /** Arguments for an external MCP tool (`mcp__<server>__<tool>`). */
  args?: Record<string, unknown>;
};

/** Tools that change the ledger or run work — as opposed to just showing it. */
const WORK_TOOLS = new Set(['create_project', 'create_request', 'plan', 'run_task']);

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

export async function callAction(
  store: Store,
  call: Call,
  automode: boolean,
  emit?: (ev: ToolEvent) => void,
): Promise<ActionOut> {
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
      const title = await generateTitle(desc);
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
      const t = store.createRequest(p.id, title);
      return { label: `created a request “${title}” in “${p.title}”`, result: `request ${t.id}` };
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
      for (const t of titles) store.createRequest(p.id, t);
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
      if (!todo && (call.title ?? '').trim()) todo = store.createRequest(p.id, call.title!.trim());
      if (!todo) todo = p.todos.find((t) => t.state !== 'done');
      if (!todo) return { label: 'nothing to run', result: 'no-op' };
      if (!automode) {
        return { label: `asked to start “${todo.title}” — confirm to run it`, result: `not run (needs confirmation); request ${todo.id}`, stop: true };
      }
      await runTodo(store, todo.id, { emit });
      return { label: `ran an agent on “${todo.title}”`, result: `task ${todo.id} finished` };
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

You can also ACT, not only talk. Decide the action from the user's intent, then reply with ONE JSON object on its own line and nothing else:

- They want to RUN / START / FINISH / COMPLETE / DO / GET DONE / WORK ON / EXECUTE existing work → {"tool":"run_task"}   (add "title" only if they named a specific task)
- They want to ADD / CREATE / FILE a request or task → {"tool":"create_request","title":"..."}
- They want to PLAN / BREAK DOWN a goal into steps → {"tool":"plan","goal":"...","titles":["first step","second step"]}
- They want a brand-new project / "make an app for X" → {"tool":"create_project","description":"..."}
- They ask about a project ("what's the status of X", "tell me about X") → {"tool":"show_project","project_id":"..."}
- They ask about their projects in general → {"tool":"show_projects"}

Rules:
- Do NOT call any tool unless the user explicitly asks you to create, file, plan, run, or show something. A greeting, a question, an opinion, or any ordinary conversation gets one short sentence of plain prose and NO JSON.
- When they ask about a project, call show_project/show_projects so the surface can render the card, then add one short sentence.
- If they ask to run, start, finish or do existing work, you MUST call run_task. Never answer that with a plan or new requests.
- Use ONLY these tool names: create_project, create_request, plan, run_task (plus any external MCP tools listed below, if present). NEVER invent a tool.
- Do one action at a time. If the user asked for several things, keep going until they are all done, then stop.
- Use only project ids from the state above.
- After create_project returns a project id, pass that exact id as project_id on every following create_request/plan call.
- Always include project_id on create_request and plan.
- For a plan, give 2-5 short, concrete titles.
- For anything else — a question, an opinion, small talk — just answer in one or two short sentences of plain prose, with no JSON.
- Never say you did something unless you emitted the block.`;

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
  action?: { name?: string; label: string };
  /** A phase label for the surface (e.g. "deputing a pip" instead of "thinking"). */
  status?: string;
  /** Hidden reasoning / the deputation's rationale — shown as ghost text. */
  think?: string;
  /** A project the surface should render as a card. */
  card?: ProjectCardData;
  /** A file write, streamed live so the surface can render a diff. */
  diff?: { path: string; before: string; after: string };
  error?: string;
}

/** The tool loop: model → optional action → repeat → final prose. Streams both
 * prose tokens and action events so a surface can show the trajectory live. */
export async function* toolStream(
  store: Store,
  input: { prompt?: string; system?: string; messages?: Array<{ role: 'user' | 'assistant'; content: string }>; automode?: boolean },
): AsyncGenerator<ToolEvent> {
  const history = input.messages?.length ? [...input.messages] : [{ role: 'user' as const, content: input.prompt ?? '' }];
  const instruction = await toolInstruction();
  const system = input.system ? `${input.system}${instruction}` : instruction;
  const forceRun = runIntent(input.prompt ?? input.messages?.at(-1)?.content ?? '');
  let ranTask = false;
  let deputed = false;
  const seen = new Set<string>();

  // "@Name" in the message hands the turn to that pip — its model and objective.
  const mentionedPip = (() => {
    const text = input.prompt ?? input.messages?.at(-1)?.content ?? '';
    const m = /(?:^|\s)@([\w-]+)/.exec(text);
    if (!m) return null;
    return store.pips().find((p) => p.name.toLowerCase() === m[1].toLowerCase()) ?? null;
  })();
  let announcedMention = false;

  for (let step = 0; step < 8; step++) {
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
      for await (const c of streamChunks({ prompt: input.prompt ?? '', system: callSystem, messages: history, numPredict: 500, model: mentionedPip?.model || undefined })) {
        if (c.think) yield { think: c.think };
        if (c.token) reply += c.token;
      }
    } catch (err) {
      yield { error: (err as Error).message };
      return;
    }
    reply = reply.trim();
    let call = extractToolCall(reply);
    let forced = false;
    // hard bias: if they clearly asked to run the work, don't accept a plan/create
    if (forceRun && !ranTask && (!call || call.tool !== 'run_task')) {
      call = { tool: 'run_task' } as typeof call;
      forced = true;
    }
    if (!call) {
      for (const piece of chunk(prose(reply) || reply)) yield { token: piece };
      return;
    }
    if (!forced) {
      const before = prose(reply);
      if (before) for (const piece of chunk(before)) yield { token: piece };
    }
    // The model sometimes re-issues the same call inside the "keep going" loop —
    // stop rather than repeat work.
    const sig = `${call.tool}:${JSON.stringify(call)}`;
    if (seen.has(sig)) break;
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
    const running = callAction(store, call as Call, !!input.automode, (ev) => buf.push(ev as ToolEvent)).then(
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
    if (call.tool === 'run_task') ranTask = true;
    yield { action: { name: call.tool, label: out.label } };
    // Showing a project/card is terminal — there is no next step to take.
    if (call.tool === 'show_project' || call.tool === 'show_projects') return;
    if (out.stop) {
      for (const piece of chunk('Want me to start it? Turn on automode (or say go) and I will.')) yield { token: piece };
      return;
    }
    // Loop: hand the result back so the model takes the NEXT step — several
    // commands run in one turn — or wraps up in prose when the work is done.
    history.push({
      role: 'user',
      content: `(${call.tool} -> ${out.result}) Keep going: take the next step if there is one, otherwise reply in one short sentence, with no JSON.`,
    });
  }
  yield { token: ' (stopped — too many steps)' };
}
