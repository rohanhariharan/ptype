import { useEffect, useRef, useState } from "react";

/** The quiet work log: a collapsible group of steps drawn on a timeline spine.
 *  No tool icons, no shimmer on finished work. A step is a verb, a target and
 *  a result; only the step that is actually running gets a pulse. */
export interface WorkLogAction {
  tool?: string;
  text?: string;
  running?: boolean;
  kind?: string;
  args?: string;
  result?: string;
  /** Pictures this step produced (a UI check's screenshots). */
  images?: string[];
  ms?: number;
  ts?: number;
  endedAt?: number;
}

type Tone = "quiet" | "pass" | "fail" | "live";

const VERBS: Record<string, string> = {
  read_file: "Read",
  read: "Read",
  list_dir: "Listed",
  diagnostics: "Checked",
  lsp: "Checked",
  definition: "Found",
  references: "Found",
  symbols: "Listed",
  hover: "Read",
  write_file: "Wrote",
  write_files: "Wrote",
  write: "Wrote",
  run: "Ran",
  shell: "Ran",
  test: "Tested",
  web_search: "Searched",
  academic_search: "Searched",
  search_workspace: "Searched",
  memory_create: "Remembered",
  memory_write: "Updated",
  memory_read: "Recalled",
  memory_delete: "Forgot",
  open_surface: "Opened",
  create_project: "Created",
  create_request: "Filed",
  plan: "Planned",
  run_task: "Started",
  serve: "Served",
  serve_stop: "Stopped",
  ask_user: "Asked",
  show_project: "Showed",
  show_projects: "Showed",
  digest: "Read",
  check_ui: "Checked",
};

function capitalize(value: string): string {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
}

function strip(raw: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    if (pattern.test(raw)) return raw.replace(pattern, "").trim();
  }
  return raw;
}

export function actionParts(action: WorkLogAction): {
  verb: string;
  target: string;
  status?: string;
  tone: Tone;
} {
  const raw = (action.text ?? "").trim();
  const tool = (action.tool ?? "").toLowerCase();
  const kind = (action.kind ?? "").toLowerCase();

  if (kind === "think") {
    const note = tool === "note";
    return {
      verb: note ? "Note" : "Thought",
      target: (action.args ?? raw).trim(),
      status: note ? undefined : action.ms != null ? `${(action.ms / 1000).toFixed(1)}s` : undefined,
      tone: "quiet",
    };
  }

  let verb = VERBS[tool] ?? (tool.startsWith("mcp__") ? "Called" : kind ? capitalize(kind) : "Did");
  let target = raw;
  let status = (action.result ?? "").split("\n")[0]?.trim().slice(0, 80) || undefined;
  let tone: Tone = "quiet";

  const lspTool =
    tool === "lsp" ||
    tool === "diagnostics" ||
    tool === "definition" ||
    tool === "references" ||
    tool === "symbols" ||
    tool === "hover";

  if (lspTool) {
    // A language-server step reads as an action with an outcome: "Checked
    // app.ts — clean", "Found 2 errors in app.ts", "Read app.ts:12".
    const couldNot = /^could not/i.test(raw);
    const errored = /^\d+\s+error/i.test(raw);
    const missing = /^(no |nothing under|0 )/i.test(raw);
    const VERB_BY_TOOL: Record<string, string> = {
      lsp: "Checked",
      diagnostics: "Checked",
      definition: "Found",
      references: "Found",
      symbols: "Listed",
      hover: "Read",
    };
    verb = couldNot ? "Couldn't check" : errored || missing ? "Found" : VERB_BY_TOOL[tool] ?? "Checked";
    target = strip(raw, [/^could not check\s+/i]);
    tone = errored ? "fail" : missing || couldNot ? "quiet" : "pass";
    // The sentence already says the outcome; a "fail" chip would repeat it.
    status = undefined;
  } else if (tool === "test" || kind === "test") {
    const text = `${raw} ${status ?? ""}`;
    const failed = /fail|error|✗/i.test(text);
    const passed = /pass|ok|✓/i.test(text);
    verb = failed ? "Failed" : passed ? "Passed" : "Tested";
    target = strip(raw, [/^test\s+(passed|failed)\s*:?\s*/i, /^tested\s*:?\s*/i]);
    tone = failed ? "fail" : passed ? "pass" : "quiet";
    status = failed ? "fail" : passed ? "pass" : status;
  } else if (tool === "check_ui" || kind === "ui") {
    const failed = /fail/i.test(`${raw} ${status ?? ""}`);
    verb = failed ? "Failed" : "Passed";
    target = "UI check";
    status = failed ? "fail" : "pass";
    tone = failed ? "fail" : "pass";
  } else if (tool === "run" || kind === "shell") {
    verb = "Ran";
    target = strip(raw, [/^ran\s*:?\s*/i, /^command failed\s*:?\s*/i, /^\$\s*/]);
    if (/failed|error/i.test(raw)) {
      tone = "fail";
      status = "fail";
    }
  } else if (tool.includes("write") || kind === "write") {
    verb = "Wrote";
    target = strip(raw, [/^wrote\s*:?\s*/i, /^could not write\s*/i]).replace(/\s*\(\d+\s+bytes\)$/i, "");
  } else if (tool === "list_dir") {
    verb = "Listed";
    target = strip(raw, [/^listed\s*:?\s*/i, /^could not list\s*/i]);
  } else if (tool.includes("read") || kind === "read") {
    verb = "Read";
    target = strip(raw, [/^read\s*:?\s*/i, /^could not read\s*/i]);
  } else if (tool.includes("search") || kind === "search" || kind === "net") {
    verb = "Searched";
    target = strip(raw, [/^searched\s+(the web\s+|the workspace\s+)?for\s*/i, /^searched\s*/i]);
  } else if (tool.startsWith("mcp__")) {
    verb = "Called";
    target = strip(raw, [/^called\s*/i]);
  } else if (tool === "open_surface") {
    verb = "Opened";
    target = strip(raw, [/^opened\s*/i]);
  } else if (tool === "memory_create" || tool === "memory_write" || tool === "memory_read" || tool === "memory_delete") {
    verb = VERBS[tool] ?? "Remembered";
    target = strip(raw, [/^remembered\s*/i, /^updated\s*/i, /^recalled\s*/i, /^forgot\s*/i]);
  } else if (tool === "create_project" || tool === "create_request") {
    verb = VERBS[tool] ?? "Created";
    target = strip(raw, [/^created\s+(a\s+)?(project|request)\s*/i]);
  } else if (tool === "plan") {
    verb = "Planned";
    target = strip(raw, [/^planned\s*/i]);
  } else if (tool === "run_task") {
    verb = "Started";
    target = strip(raw, [/^started\s*/i]);
  }

  // Language-server rows already say the outcome in the sentence.
  if (!lspTool && (/^could not\b/i.test(raw) || /\bfailed\b/i.test(raw))) {
    tone = "fail";
    if (!status) status = "failed";
    target = strip(target, [/^could not\s+(read|list|write|open|start|run)\s*/i]);
  }

  // The trajectory has compact args; those beat a prose label.
  if (action.args?.trim()) target = action.args.trim();
  if (!target) target = raw;

  if (action.running) {
    tone = "live";
    status = "working";
  }

  return { verb, target, status, tone };
}

function elapsedLabel(start: number, end: number): string {
  const total = Math.max(0, Math.floor((end - start) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const parts: string[] = [];
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds || parts.length === 0) parts.push(`${seconds}s`);
  return parts.join(" ");
}

/** One step. Click it to see the command that ran and what came back. */
function ActionRow({ action, index }: { action: WorkLogAction; index: number }) {
  const [open, setOpen] = useState(false);
  const { verb, target, status, tone } = actionParts(action);
  const args = (action.args ?? "").trim();
  const result = (action.result ?? "").trim();
  const shots = action.images ?? [];
  const canOpen = !!(args || result || shots.length);

  return (
    <div className="worklog-item">
      <button
        type="button"
        className={`worklog-row${action.running ? " running" : ""}${tone === "pass" ? " pass" : ""}${tone === "fail" ? " fail" : ""}${canOpen ? " expandable" : ""}`}
        style={{ animationDelay: `${Math.min(index, 10) * 26}ms` }}
        onClick={() => canOpen && setOpen((value) => !value)}
        aria-expanded={canOpen ? open : undefined}
        disabled={!canOpen}
      >
        <span className="worklog-verb">{verb}</span>
        {target ? <span className="worklog-target">{target}</span> : null}
        {status ? <span className={`worklog-state ${tone}`}>{status}</span> : null}
        {canOpen ? <span className={`worklog-more${open ? " on" : ""}`} aria-hidden="true" /> : null}
      </button>

      {open ? (
        <div className="worklog-detail">
          {shots.length ? (
            <div className="worklog-shots">
              {shots.map((src, at) => (
                <img key={at} src={src} alt="" />
              ))}
            </div>
          ) : null}
          {args ? (
            <>
              <span className="worklog-detail-label">command</span>
              <pre>{args}</pre>
            </>
          ) : null}
          {result ? (
            <>
              <span className="worklog-detail-label">output</span>
              <pre>{result}</pre>
            </>
          ) : null}
          {!result && !shots.length ? <span className="worklog-detail-empty">No output was returned.</span> : null}
        </div>
      ) : null}
    </div>
  );
}

/** A pause to think is part of the work, not a separate record: it sits in the
 *  same group and folds away with it. */
function ThoughtRow({ action }: { action: WorkLogAction }) {
  const [open, setOpen] = useState(false);
  const text = (action.args ?? action.text ?? "").trim();
  const ms = action.ms ?? (action.ts && action.endedAt ? action.endedAt - action.ts : undefined);
  const span = ms && ms >= 1000 ? `${Math.round(ms / 1000)}s` : ms ? "1s" : "";
  return (
    <div className="worklog-item thought">
      <button
        type="button"
        className={`worklog-row${open ? " on" : ""}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="worklog-verb">Thought</span>
        {span ? <span className="worklog-state">{span}</span> : null}
        <span className={`worklog-more${open ? " on" : ""}`} aria-hidden="true" />
      </button>
      {open ? (
        <div className="worklog-detail">
          <pre className="thought-text">{text || "No reasoning was returned."}</pre>
        </div>
      ) : null}
    </div>
  );
}

export function ActionRows({ actions }: { actions: WorkLogAction[] }) {
  return (
    <>
      {actions.map((action, index) =>
        action.kind === "think" ? (
          <ThoughtRow action={action} key={index} />
        ) : (
          <ActionRow action={action} index={index} key={index} />
        ),
      )}
    </>
  );
}

/** Which family a tool belongs to in the collapsed tally. The order here is the
 *  order the lines appear, so the numbers stay in the same place every turn. */
const GROUPS: Array<{ label: string; tools: RegExp }> = [
  { label: "Shell", tools: /^(run|serve|serve_stop|jobs|background)$/ },
  { label: "Read, Write, Edit", tools: /^(read_file|write_file|write_files|edit|patch)$/ },
  { label: "Search", tools: /^(grep|glob|web_search|search|academic_search)$/ },
  { label: "Web", tools: /^(webfetch|fetch)$/ },
  { label: "Browser", tools: /^(check_ui|open_surface)$/ },
  { label: "Agent", tools: /^(spawn_agent|run_task|plan)$/ },
  { label: "Ask", tools: /^(ask_user|permission)$/ },
  { label: "Skill", tools: /^(load_skill)$/ },
  { label: "JS", tools: /^(execute)$/ },
];

function groupLabel(tool: string): string {
  const name = tool.toLowerCase();
  const found = GROUPS.find((group) => group.tools.test(name));
  if (found) return found.label;
  if (name.startsWith("mcp__")) return "MCP";
  if (name.startsWith("memory")) return "Memory";
  if (name.startsWith("connector") || name.startsWith("email")) return "Connectors";
  return tool || "Did";
}

/** "4 Shell · 9 Read, Write, Edit" — what the run touched, in the order the
 *  families are listed above and then whatever else showed up. */
export function toolCounts(actions: WorkLogAction[]): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const action of actions) {
    if (action.kind === "think") continue;
    const label = groupLabel(action.tool ?? "");
    if (!counts.has(label)) order.push(label);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const ranked = order.map((label) => ({ label, count: counts.get(label) ?? 0 }));
  ranked.sort((a, b) => {
    const ai = GROUPS.findIndex((group) => group.label === a.label);
    const bi = GROUPS.findIndex((group) => group.label === b.label);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  return ranked;
}

export default function WorkLog({ actions, active = false }: { actions: WorkLogAction[]; active?: boolean }) {
  const running = active || actions.some((action) => action.running);
  const [open, setOpen] = useState(false);
  const mountedAt = useRef(Date.now());
  const stoppedAt = useRef<number | null>(null);
  const [now, setNow] = useState(Date.now());

  const firstTs = actions.find((action) => typeof action.ts === "number")?.ts;
  const endedAt = [...actions].reverse().find((action) => typeof action.endedAt === "number")?.endedAt;
  // A group restored from disk has no end stamp; the last step's own time is
  // the honest one, not the moment the app happened to reopen it.
  const lastTs = [...actions].reverse().find((action) => typeof action.ts === "number")?.ts;

  useEffect(() => {
    if (!running) {
      if (stoppedAt.current == null) stoppedAt.current = endedAt ?? lastTs ?? Date.now();
      return;
    }
    stoppedAt.current = null;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running, endedAt, lastTs]);

  const start = firstTs ?? mountedAt.current;
  const end = running ? now : endedAt ?? stoppedAt.current ?? Date.now();
  const time = start ? elapsedLabel(start, end) : "";
  const counts = toolCounts(actions);

  return (
    <div className={`worklog${running ? " live" : ""}`}>
      <button
        type="button"
        className="worklog-head"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="worklog-headline">
          <span className="worklog-title">{running ? "Working" : "Worked"}</span>
          {time ? <span className="worklog-time">{time}</span> : null}
        </span>
        {/* The tally is the collapsed view: open it and the rows speak for
            themselves, so the numbers get out of the way. */}
        {!open && counts.length ? (
          <span className="worklog-counts">
            {counts.map((item) => (
              <span className="worklog-count" key={item.label}>
                <span className="worklog-count-n">{item.count}</span>
                {item.label}
              </span>
            ))}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="worklog-body">
          <ActionRows actions={actions} />
        </div>
      ) : null}
    </div>
  );
}
