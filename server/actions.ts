import { chat, generateTitle } from './llm';
import { extractToolCall, prose, runTodo } from './agent';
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
};

function pickProject(store: Store, id?: string) {
  return (id ? store.project(id) : undefined) ?? store.projects()[0];
}

export async function callAction(store: Store, call: Call, automode: boolean): Promise<ActionOut> {
  switch (call.tool) {
    case 'create_project': {
      const desc = (call.description ?? call.title ?? '').trim();
      if (!desc) return { label: 'skipped an empty project', result: 'no-op' };
      const title = await generateTitle(desc);
      const p = store.createProject(title, desc, 48, 10, 'dev-demo');
      return { label: `created a project “${p.title}”`, result: `project ${p.id}` };
    }
    case 'create_request': {
      const title = (call.title ?? '').trim();
      if (!title) return { label: 'skipped an empty request', result: 'no-op' };
      const p = pickProject(store, call.project_id);
      if (!p) return { label: 'no project to file into', result: 'no-op' };
      const t = store.createRequest(p.id, title);
      return { label: `created a request “${title}” in “${p.title}”`, result: `request ${t.id}` };
    }
    case 'plan': {
      const p = pickProject(store, call.project_id);
      if (!p) return { label: 'no project to plan into', result: 'no-op' };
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
      if (!p) return { label: 'nothing to run', result: 'no-op' };
      let todo = call.todo_id ? p.todos.find((t) => t.id === call.todo_id) : undefined;
      const want = (call.title ?? '').trim().toLowerCase();
      if (!todo && want) todo = p.todos.find((t) => t.title.toLowerCase() === want);
      if (!todo && (call.title ?? '').trim()) todo = store.createRequest(p.id, call.title!.trim());
      if (!todo) todo = p.todos.find((t) => t.state !== 'done');
      if (!todo) return { label: 'nothing to run', result: 'no-op' };
      if (!automode) {
        return { label: `asked to start “${todo.title}” — confirm to run it`, result: `not run (needs confirmation); request ${todo.id}`, stop: true };
      }
      await runTodo(store, todo.id);
      return { label: `ran an agent on “${todo.title}” — done`, result: `task ${todo.id} finished` };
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

Rules:
- If they ask to run, start, finish or do existing work, you MUST call run_task. Never answer that with a plan or new requests.
- Use ONLY these tool names: create_project, create_request, plan, run_task. NEVER invent a tool.
- Do one action at a time. If the user asked for several things, keep going until they are all done, then stop.
- Use only project ids from the state above.
- For a plan, give 2-5 short, concrete titles.
- For anything else — a question, an opinion, small talk — just answer in one or two short sentences of plain prose, with no JSON.
- Never say you did something unless you emitted the block.`;

/** Strong "go do the work" intent — used to force run_task when the model
 * reaches for a plan/create instead. */
export function runIntent(prompt: string): boolean {
  const p = (prompt || '').toLowerCase();
  return /\b(run|start|kick ?off|finish|complete|execute|carry out|get (it|that|them) done|do (it|that|this|the rest|the remaining)|work on|go ahead)\b/.test(p)
    && !/\b(plan|break down|breakdown)\b/.test(p);
}

function* chunk(s: string) {
  for (const w of s.split(/(\s+)/)) if (w) yield w;
}

export interface ToolEvent {
  token?: string;
  action?: { name?: string; label: string };
  error?: string;
}

/** The tool loop: model → optional action → repeat → final prose. Streams both
 * prose tokens and action events so a surface can show the trajectory live. */
export async function* toolStream(
  store: Store,
  input: { prompt?: string; system?: string; messages?: Array<{ role: 'user' | 'assistant'; content: string }>; automode?: boolean },
): AsyncGenerator<ToolEvent> {
  const history = input.messages?.length ? [...input.messages] : [{ role: 'user' as const, content: input.prompt ?? '' }];
  const system = input.system ? `${input.system}${TOOL_INSTRUCTION}` : TOOL_INSTRUCTION;
  const forceRun = runIntent(input.prompt ?? input.messages?.at(-1)?.content ?? '');
  let ranTask = false;

  for (let step = 0; step < 8; step++) {
    let reply = '';
    try {
      reply = await chat({ prompt: input.prompt ?? '', system, messages: history, numPredict: 500 });
    } catch (err) {
      yield { error: (err as Error).message };
      return;
    }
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
    // tell the surface an agent is starting, before the (long) run
    if (call.tool === 'run_task' && input.automode) {
      yield { action: { name: 'run_task', label: 'starting an agent — this can take a minute' } };
    }
    history.push({ role: 'assistant', content: reply });
    const out = await callAction(store, call as Call, !!input.automode);
    if (call.tool === 'run_task') ranTask = true;
    yield { action: { name: call.tool, label: out.label } };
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
