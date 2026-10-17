import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { stateContext, talkSystem } from "../lib/instrument";
import { projectFor, projectRecord, relTime } from "../lib/useEngine";
import Mark from "../components/Mark";
import Pip from "../components/Pip";
import HoldButton from "../components/HoldButton";
import DiffView from "../components/DiffView";
import ProjectCard from "../components/ProjectCard";
import Mentions from "../components/Mentions";
import RunDetail from "../components/RunDetail";
import type { Pip as PipModel, ProjectCard as ProjectCardData, Thread as ThreadModel } from "../lib/types";

interface Turn {
  role: "you" | "pip" | "tool" | "cue" | "diff" | "card";
  text: string;
  tool?: string;
  running?: boolean;
  id?: number;
  path?: string;
  before?: string;
  after?: string;
  card?: ProjectCardData;
}

const TOOL_STATUS: Record<string, string> = {
  plan: "planning",
  run_task: "working",
  create_request: "filing a request",
  create_project: "creating a project",
  depute: "deputing a pip",
  mention: "handing off",
};

const COMMANDS: Array<{ cmd: string; hint: string }> = [
  { cmd: "/run", hint: "run the next task" },
  { cmd: "/bg", hint: "run this in the background" },
  { cmd: "/plan", hint: "plan a goal into steps" },
  { cmd: "/new", hint: "create a project" },
  { cmd: "/show", hint: "show your projects" },
  { cmd: "/help", hint: "what Pip can do" },
  { cmd: "/clear", hint: "clear the conversation" },
];

/** Turn a slash command into the ask Pip actually gets. */
function expandCommand(s: string): { clear?: boolean; prompt: string } {
  const m = /^\/(\w+)\s*([\s\S]*)$/.exec(s.trim());
  if (!m) return { prompt: s };
  const name = m[1].toLowerCase();
  const rest = m[2].trim();
  switch (name) {
    case "clear":
      return { clear: true, prompt: "" };
    case "run":
      return { prompt: rest || "run the next task" };
    case "plan":
      return { prompt: rest ? `plan: ${rest}` : "plan the next steps" };
    case "new":
      return { prompt: `create a project: ${rest}` };
    case "show":
      return { prompt: "show me my projects" };
    case "help":
      return { prompt: "what can you do?" };
    default:
      return { prompt: s };
  }
}

interface PaletteItem {
  label: string;
  hint: string;
  insert: string;
}
interface Palette {
  kind: "slash" | "mention";
  items: PaletteItem[];
  index: number;
}

export default function Talk({ engine, active }: { engine: EngineState; active: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [sweep, setSweep] = useState(0);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("thinking");
  const [thoughts, setThoughts] = useState("");
  const [showThoughts, setShowThoughts] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [automode, setAutomode] = useState(() => localStorage.getItem("ptype.automode") === "1");
  const [pips, setPips] = useState<PipModel[]>([]);
  const [palette, setPalette] = useState<Palette | null>(null);
  const [view, setView] = useState<string>("pip"); // "pip" or a thread's todo_id
  const scroller = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const pipId = useRef<number | null>(null); // id of the bubble we stream prose into
  const seq = useRef(0);

  const state = useMemo(() => stateContext(engine.snapshot), [engine.snapshot]);

  // The chat strip: the live Pip chat first, then every run, newest first.
  const threads = useMemo(() => {
    const list = engine.snapshot?.threads ?? [];
    return [...list].sort((a, b) => (b.messages.at(-1)?.ts ?? 0) - (a.messages.at(-1)?.ts ?? 0));
  }, [engine.snapshot]);
  const thread = view === "pip" ? null : threads.find((t) => t.todo_id === view) ?? null;

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, status]);
  // replay the gradient sweep each time the Talk tab is entered
  useEffect(() => {
    if (active) setSweep((n) => n + 1);
  }, [active]);
  useEffect(() => {
    localStorage.setItem("ptype.automode", automode ? "1" : "0");
  }, [automode]);
  // Fetch pips once the engine is actually up (Talk mounts before it boots),
  // and re-fetch so newly hatched pips show up in the @ palette.
  useEffect(() => {
    if (!engine.online) return;
    void api.pips().then(setPips).catch(() => {});
  }, [engine.online]);
  // Rebuild the palette when the pip list arrives/changes.
  useEffect(() => {
    setPalette(palettesFor(input));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pips]);

  /** The floating palette: slash commands at the start, @mentions anywhere. */
  function palettesFor(value: string): Palette | null {
    const slash = /^\/(\w*)$/.exec(value);
    if (slash) {
      const q = slash[1].toLowerCase();
      const items = COMMANDS.filter((c) => c.cmd.slice(1).startsWith(q)).map((c) => ({ label: c.cmd, hint: c.hint, insert: `${c.cmd} ` }));
      return items.length ? { kind: "slash", items, index: 0 } : null;
    }
    const at = /(^|\s)@([\w-]*)$/.exec(value);
    if (at) {
      const q = at[2].toLowerCase();
      const items = pips
        .filter((p) => p.name.toLowerCase().includes(q))
        .map((p) => ({ label: `@${p.name}`, hint: p.job || "pip", insert: `@${p.name} ` }));
      return items.length ? { kind: "mention", items, index: 0 } : null;
    }
    return null;
  }

  function acceptPalette(item: PaletteItem) {
    if (palette?.kind === "slash") setInput(item.insert);
    else setInput((v) => v.replace(/@[\w-]*$/, item.insert));
    setPalette(null);
  }

  async function send(prompt?: string) {
    const raw = (prompt ?? input).trim();
    if (!raw || busy) return;
    // /bg — hand the whole thing to the engine as a background chat.
    const bg = /^\/bg\b\s*([\s\S]*)$/.exec(raw);
    if (bg) {
      const p = bg[1].trim();
      setInput("");
      setPalette(null);
      setErr(null);
      if (!p) {
        setErr("usage: /bg <what to do>");
        return;
      }
      try {
        await api.startJob(p);
        setTurns((cur) => [
          ...cur,
          { role: "you", text: `/bg ${p}` },
          { role: "cue", text: "started a background chat — watch it in Background" },
        ]);
        engine.refresh();
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    const { clear, prompt: q } = expandCommand(raw);
    setInput("");
    setPalette(null);
    setErr(null);
    setView("pip");
    if (clear) {
      setTurns([]);
      return;
    }
    if (!q) return;

    const hist = turns
      .filter((t) => t.role === "you" || t.role === "pip")
      .map((t) => ({ role: t.role === "you" ? "user" : "assistant", content: t.text }));

    setTurns((cur) => [...cur, { role: "you", text: q }]);
    setBusy(true);
    setStatus("thinking");
    setThoughts("");
    setShowThoughts(false);
    pipId.current = null;
    abort.current = new AbortController();

    try {
      await api.streamTools([...hist, { role: "user", content: q }], {
        system: talkSystem + "\n\n" + state,
        automode,
        onStatus: (s) => setStatus(s),
        onThink: (t) => setThoughts((cur) => cur + t),
        onCard: (c) => setTurns((cur) => [...cur, { role: "card", text: c.title, card: c }]),
        onDiff: (d) =>
          setTurns((cur) => {
            // The agent often rewrites the same file across steps — keep one diff
            // per path (updated in place) instead of stacking ever-smaller ones.
            const i = cur.findIndex((t) => t.role === "diff" && t.path === d.path);
            if (i >= 0) {
              const copy = [...cur];
              copy[i] = { ...copy[i], before: d.before, after: d.after };
              return copy;
            }
            return [...cur, { role: "diff", text: d.path, path: d.path, before: d.before, after: d.after }];
          }),
        onToken: (tok) => {
          if (pipId.current == null) pipId.current = ++seq.current;
          const id = pipId.current;
          setTurns((cur) => {
            const copy = [...cur];
            const i = copy.findIndex((t) => t.id === id);
            if (i >= 0) copy[i] = { ...copy[i], text: copy[i].text + tok };
            else copy.push({ role: "pip", text: tok, id });
            return copy;
          });
        },
        onAction: (a) => {
          const running = /starting/i.test(a.label);
          setStatus(TOOL_STATUS[a.name ?? ""] ?? "working");
          setTurns((cur) => {
            const copy = [...cur];
            for (let i = copy.length - 1; i >= 0; i--) {
              if (copy[i].role === "tool" && copy[i].running) {
                copy[i] = { ...copy[i], running: false };
                break;
              }
            }
            copy.push({ role: "tool", text: a.label, tool: a.name, running });
            return copy;
          });
        },
        signal: abort.current.signal,
      });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setBusy(false);
      setTurns((cur) => cur.map((t) => (t.role === "tool" && t.running ? { ...t, running: false } : t)));
      engine.refresh();
    }
  }

  const last = turns[turns.length - 1];
  const showThinking = busy && !(last?.role === "pip" && last.text.trim()) && !(last?.role === "tool" && last.running);
  const activeModel = engine.models?.provider.model ?? engine.config?.model ?? "";

  return (
    <div className="chat">
      <div className="chat-tabs">
        <button className={`chat-tab${view === "pip" ? " on" : ""}`} onClick={() => setView("pip")}>
          <span className="tab-dot" />
          Pip
        </button>
        {threads.map((t) => (
          <button
            key={t.todo_id}
            className={`chat-tab${view === t.todo_id ? " on" : ""}`}
            onClick={() => setView(t.todo_id)}
            title={t.title}
          >
            {t.title}
          </button>
        ))}
      </div>

      <div className="chat-scroll" ref={scroller}>
        {thread ? (
          <ThreadView
            thread={thread}
            projectId={projectFor(engine.snapshot, thread.todo_id)}
            projectTitle={projectRecord(engine.snapshot, thread.todo_id)?.title}
          />
        ) : turns.length === 0 ? (
          <div className="chat-empty">
            <Pip />
            <h2 key={sweep} className="rainbow-text sweep" style={{ fontSize: 42, fontWeight: 700, fontStyle: "italic" }}>Ask Pip</h2>
            <p className="muted">
              Ask about your projects — or tell Pip to actually do things: create projects, file requests, plan, run agents.
            </p>
            <div className="toolbar" style={{ justifyContent: "center" }}>
              {["What should I work on next?", "Plan a launch checklist", "Run the next task"].map((q) => (
                <button key={q} className="btn btn-sm" onClick={() => void send(q)}>{q}</button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((t, i) => {
            if (t.role === "cue") return <div key={i} className="cue-line">✦ {t.text}</div>;
            if (t.role === "diff") return <DiffView key={i} path={t.path ?? t.text} before={t.before ?? ""} after={t.after ?? ""} />;
            if (t.role === "card" && t.card) return <ProjectCard key={i} card={t.card} />;
            if (t.role === "tool")
              return (
                <div key={i} className="action-line">
                  <span className="arw">→</span>
                  <span className="txt">{t.text}</span>
                  {t.running ? <span className="spinner" style={{ width: 11, height: 11 }} /> : null}
                </div>
              );
            const streaming = t.role === "pip" && busy && i === turns.length - 1;
            return (
              <div key={i} className={`turn ${t.role}`}>
                <div className="av">
                  {t.role === "pip" ? (
                    <Mark className="mark" />
                  ) : (
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <circle cx="12" cy="8" r="3.4" />
                      <path d="M5.5 19a6.5 6.5 0 0 1 13 0" />
                    </svg>
                  )}
                </div>
                <div className="body">
                  <div className="bubble">
                    <Mentions text={t.text} />
                    {streaming ? <span className="blink">▍</span> : null}
                  </div>
                  {t.role === "pip" && t.text.trim() && !streaming ? <CopyBtn text={t.text} /> : null}
                </div>
              </div>
            );
          })
        )}

        {showThinking || thoughts ? (
          <div className={`thinking ${showThoughts ? "open" : ""}`}>
            <button className="ghost-toggle" onClick={() => setShowThoughts((v) => !v)} disabled={!thoughts}>
              {busy ? <span className="spinner" /> : <span className="ghost-dot" />}
              <span className="lbl">{busy ? `${status}…` : "thoughts"}</span>
              {thoughts ? <span className="chev">{showThoughts ? "▾" : "▸"}</span> : null}
            </button>
            {showThoughts && thoughts ? <pre className="ghost">{thoughts}</pre> : null}
          </div>
        ) : null}

        {err ? <div className="panel pad" style={{ color: "var(--ember)", maxWidth: 720 }}>{err}</div> : null}
      </div>

      <div className="composer">
        {palette ? (
          <div className="palette">
            {palette.items.map((it, i) => (
              <button
                key={it.label}
                className={`pal ${i === palette.index ? "sel" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  acceptPalette(it);
                }}
                onMouseEnter={() => setPalette((p) => (p ? { ...p, index: i } : p))}
              >
                <span className="pk">{it.label}</span>
                <span className="ph">{it.hint}</span>
              </button>
            ))}
          </div>
        ) : null}
        <HoldButton on={automode} onToggle={() => setAutomode((v) => !v)} />
        <div className="composer-box">
        <textarea
          value={input}
          disabled={busy}
          placeholder={busy ? "Pip is working…" : "Ask Pip — / for commands, @ to call a pip  (⏎ to send)"}
          onChange={(e) => {
            const v = e.target.value;
            setInput(v);
            setPalette(palettesFor(v));
            // Keep the @ list fresh while a mention is being typed.
            if (/(^|\s)@[\w-]*$/.test(v)) void api.pips().then(setPips).catch(() => {});
          }}
          onKeyDown={(e) => {
            if (palette) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setPalette((p) => (p ? { ...p, index: (p.index + 1) % p.items.length } : p));
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setPalette((p) => (p ? { ...p, index: (p.index - 1 + p.items.length) % p.items.length } : p));
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                acceptPalette(palette.items[palette.index]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setPalette(null);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          />
          <div className="composer-hints">
            <span className="hint">⏎ send</span>
            <span className="hint">⇧⏎ newline</span>
            <span className="hint">/ commands</span>
            <span className="hint">@ pips</span>
            <span className="spacer" />
            {automode ? <span className="hint on">automode</span> : null}
            <span className="hint model">{activeModel || "no model"}</span>
          </div>
        </div>
        {busy ? (
          <button className="btn" onClick={() => abort.current?.abort()}>Stop</button>
        ) : (
          <button className="btn btn-primary" onClick={() => void send()} disabled={!input.trim()}>Send</button>
        )}
      </div>
    </div>
  );
}

/** A run, opened from the chat strip: what it built, then the conversation. */
function ThreadView({ thread, projectId, projectTitle }: { thread: ThreadModel; projectId: string; projectTitle?: string }) {
  const last = thread.messages.at(-1)?.ts ?? 0;
  return (
    <div className="thread stack">
      <div className="toolbar">
        <span className="spacer" style={{ flex: 1 }} />
        <span className="faint" style={{ fontSize: 12 }}>{relTime(last)}</span>
      </div>
      <h1 className="page-title">{thread.title}</h1>
      <RunDetail projectId={projectId} projectTitle={projectTitle} todoId={thread.todo_id} />
      <div className="hr" />
      {thread.messages.map((m, i) => (
        <div className={`turn ${m.role === "agent" ? "pip" : "you"}`} key={i}>
          <div className="av">
            {m.role === "agent" ? (
              <Mark className="mark" />
            ) : (
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="12" cy="8" r="3.4" />
                <path d="M5.5 19a6.5 6.5 0 0 1 13 0" />
              </svg>
            )}
          </div>
          <div className="body">
            <div className="bubble">
              <Mentions text={m.text} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={`copy-btn${done ? " done" : ""}`}
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        }
      }}
      title="Copy message"
    >
      {done ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
      )}
      {done ? "copied" : "copy"}
    </button>
  );
}
