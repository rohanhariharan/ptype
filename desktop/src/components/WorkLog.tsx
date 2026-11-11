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

export function ActionRows({ actions }: { actions: WorkLogAction[] }) {
  return (
    <>
      {actions.map((action, index) => {
        const { verb, target, status, tone } = actionParts(action);
        return (
          <div
            className={`worklog-row${action.running ? " running" : ""}${tone === "pass" ? " pass" : ""}${tone === "fail" ? " fail" : ""}`}
            key={index}
            style={{ animationDelay: `${Math.min(index, 10) * 26}ms` }}
          >
            <span className="worklog-verb">{verb}</span>
            {target ? <span className="worklog-target">{target}</span> : null}
            {status ? <span className={`worklog-state ${tone}`} title={action.result?.slice(0, 2000)}>{status}</span> : null}
          </div>
        );
      })}
    </>
  );
}

export default function WorkLog({ actions, active = false }: { actions: WorkLogAction[]; active?: boolean }) {
  const running = active || actions.some((action) => action.running);
  const [open, setOpen] = useState(running);
  const wasRunning = useRef(running);
  const mountedAt = useRef(Date.now());
  const stoppedAt = useRef<number | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (wasRunning.current && !running) setOpen(false);
    if (!wasRunning.current && running) setOpen(true);
    wasRunning.current = running;
  }, [running]);

  const firstTs = actions.find((action) => typeof action.ts === "number")?.ts;
  const endedAt = [...actions].reverse().find((action) => typeof action.endedAt === "number")?.endedAt;

  useEffect(() => {
    if (!running) {
      if (stoppedAt.current == null) stoppedAt.current = endedAt ?? Date.now();
      return;
    }
    stoppedAt.current = null;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running, endedAt]);

  const start = firstTs ?? mountedAt.current;
  const end = running ? now : endedAt ?? stoppedAt.current ?? Date.now();
  const time = start ? elapsedLabel(start, end) : "";

  return (
    <div className={`worklog${running ? " live" : ""}`}>
      <button
        type="button"
        className="worklog-head"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="worklog-title">{running ? "Working" : "Worked"}</span>
        {time ? <span className="worklog-time">{time}</span> : null}
      </button>
      {open ? (
        <div className="worklog-body">
          <ActionRows actions={actions} />
        </div>
      ) : null}
    </div>
  );
}
