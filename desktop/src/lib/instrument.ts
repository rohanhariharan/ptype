import type { Snapshot } from "./types";

export const talkSystem =
  "You are Pip, a concise companion that knows the user's projects. " +
  "Answer in the selected reply mode. Markdown is welcome when it clarifies: short lists, inline code, fenced blocks, a table, a link. " +
  "Conversation first: if the message is not about their projects or work, just talk; do not use tools or turn it into a project. " +
  "When the task is done, do not invent new tasks or keep a loop alive to look busy. Say it is done. " +
  "If it needs checking, have a tester verify it, then stop. " +
  "When you need an answer about their work, use ask_user; never ask a work question in prose. " +
  "When the action rules call for a tool, they take precedence: reply with one JSON object and no prose. " +
  "Never use emoji.";

/** The rule that outranks everything else: never invent an answer. */
export const neverGuess =
  "Never EVER guess. If the user asks you for some sort of information, remember that " +
  "(only if needed) you may consult the web or refer back to the project material. " +
  "Never guess and never falsify information.";

/** The complete system prompt for a Talk turn: core rules, the no-guess rule,
 *  then whatever extra instructions the person has written in Settings. */
export function builtSystem(custom = ""): string {
  return [talkSystem, neverGuess, custom.trim()].filter(Boolean).join("\n\n");
}

export const instrumentInstruction = `

You may change the ledger, but ONLY when the user explicitly asks you to plan, create, add, or file work.
When you do, reply with ONE short plain sentence, then a machine block at the very end on its own line, exactly:
[instrument]{"project":{"title":"<name>","description":"<one line>"},"requests":[{"project_id":"<id or empty>","title":"<concrete task>"}]}[/instrument]
Rules:
- If the user wants a NEW project planned, include "project" (a name and a one-line description) and 2-5 concrete requests with an empty project_id.
- If it is work for an EXISTING project, omit "project" and use that project's id from the state above.
- A request title names the concrete piece of work (e.g. "Fetch job listings"), never just the project name.
- Never say you created, added or filed anything unless you ALSO emit this block.
- For anything else, emit no block and do not claim to have changed anything.
Never use markdown, headings, bold, bullets, numbering, or code fences anywhere in your reply.`;

export interface NewRequest {
  project_id?: string;
  title: string;
}

export interface NewProject {
  title: string;
  description?: string;
}

export interface Instrument {
  projects: NewProject[];
  requests: NewRequest[];
}

/** Conservative gate: only enable ledger changes when the user asks for them. */
export function wantsInstrument(q: string): boolean {
  const l = q.trim().toLowerCase();
  const i = l.search(/[ ,:;!]/);
  const lead = i >= 0 ? l.slice(0, i) : l;
  for (const v of ["add", "create", "file", "schedule", "plan", "make", "turn", "put", "break", "set", "start", "build", "draft", "organize", "organise"]) {
    if (lead === v) return true;
  }
  const phrases = [
    "plan a", "plan an", "plan the", "plan out", "plan some", "plan my", "plan for", "plan these",
    "create a project", "new project", "start a project", "set up a project", "make a project",
    "build a project", "plan a project", "break down", "break it down", "break that down",
    "add that", "add it", "add this", "add those", "add them", "add one", "add these",
    "file that", "file it", "file these", "as a request", "as a task", "into a request", "into a task",
    "a request for", "a task for", "make it a request", "make that a request",
    "turn that into", "turn it into", "new request", "new task", "schedule these", "create a plan",
  ];
  if (phrases.some((kw) => l.includes(kw))) return true;
  if (/\bplan\b/.test(l) && /\b(project|projects|task|tasks|request|requests|work|it|that|this)\b/.test(l)) return true;
  return false;
}

/** Pull a title out of explicit phrasings, so filing works without the model. */
export function parseNewRequest(q: string): string | null {
  const l = q.toLowerCase();
  const patterns = [
    "add a request to ", "add a task to ", "create a request to ", "create a task to ",
    "add a request: ", "add a task: ", "new request: ", "new task: ",
    "add a request for ", "add a task for ", "add a request ", "add a task ",
  ];
  for (const p of patterns) {
    const i = l.indexOf(p);
    if (i >= 0) {
      const title = q.slice(i + p.length).trim().replace(/[.!?]+$/, "");
      if (title) return title;
    }
  }
  return null;
}

/** The first balanced {...} object in s at or after `from` (string-aware). */
function nextObject(s: string, from = 0): { obj: string; start: number; end: number } | null {
  let start = -1;
  for (let i = from; i < s.length; i++) {
    if (s[i] === "{") { start = i; break; }
  }
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return { obj: s.slice(start, i + 1), start, end: i + 1 };
    }
  }
  return null;
}

function tryParse(obj: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(obj);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function asInstrument(v: Record<string, unknown>): Instrument | null {
  const requests = Array.isArray(v.requests) ? (v.requests as NewRequest[]) : [];
  const projectsRaw = Array.isArray(v.projects)
    ? (v.projects as NewProject[])
    : v.project && typeof v.project === "object"
      ? [v.project as NewProject]
      : [];
  if (!requests.length && !projectsRaw.length) return null;
  return { projects: projectsRaw, requests };
}

/**
 * Pull the machine block out of a reply, returning the clean text and the
 * parsed instrumentation. Tolerates a missing closing tag, fenced blocks, and
 * bare JSON objects.
 */
export function parseInstrument(s: string): { clean: string; inst: Instrument; ok: boolean } {
  const empty: Instrument = { projects: [], requests: [] };
  for (const tag of ["[instrument]", "```instrument"]) {
    const i = s.indexOf(tag);
    if (i < 0) continue;
    const rest = s.slice(i + tag.length);
    const o = nextObject(rest);
    if (!o) continue;
    const parsed = tryParse(o.obj);
    const inst = parsed ? asInstrument(parsed) : null;
    if (!inst) continue;
    let clean = (s.slice(0, i) + rest.slice(o.end)).trim();
    clean = clean.replaceAll("[/instrument]", "").replaceAll("```", "").trim();
    return { clean, inst, ok: true };
  }
  // Any bare JSON object that names a project or requests.
  let i = 0;
  while (i < s.length) {
    const o = nextObject(s, i);
    if (!o) break;
    const parsed = tryParse(o.obj);
    const inst = parsed ? asInstrument(parsed) : null;
    if (inst) {
      const clean = (s.slice(0, o.start) + s.slice(o.end)).replaceAll("```", "").trim();
      return { clean, inst, ok: true };
    }
    i = o.end;
  }
  return { clean: s, inst: empty, ok: false };
}

/** Ground the model in the live ledger; optionally focus one project. */
export function stateContext(snap: Snapshot | null, focus = ""): string {
  if (!snap || snap.projects.length === 0) return "There are no projects on this machine yet.";
  const lines: string[] = [];
  if (focus) {
    const p = snap.projects.find((x) => x.id === focus);
    if (p) {
      lines.push(`We're talking about the project "${p.title}" (${p.id}).`);
      if (p.description) lines.push(`Its brief: ${p.description}`);
    }
  }
  lines.push("Here is my current state:");
  for (const p of snap.projects) {
    let done = 0;
    let overdue = 0;
    const open: string[] = [];
    for (const t of p.todos) {
      if (t.state === "done") done++;
      else {
        if (t.state === "overdue") overdue++;
        open.push(t.result_path ? `${t.title} → ${t.result_path}` : t.title);
      }
    }
    const brief = p.description ? ` — ${p.description.slice(0, 200)}` : "";
    lines.push(`- ${p.title} (${p.id})${brief}: ${done}/${p.todos.length} done, ${overdue} overdue. Open: ${open.join(", ")}`);
  }
  return lines.join("\n");
}

export function planPrompt(goal: string, state: string): string {
  return (
    state +
    "\n\nPlan the goal below as a NEW project: name it, give it a one-line description, and break it into 2-5 concrete requests. Then append the instrument block with the project and its requests (empty project_id).\nGoal: " +
    goal
  );
}
