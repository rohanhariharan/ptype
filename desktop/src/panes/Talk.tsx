import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import {
  instrumentInstruction,
  parseInstrument,
  parseNewRequest,
  planPrompt,
  stateContext,
  talkSystem,
  wantsInstrument,
} from "../lib/instrument";
import Mark from "../components/Mark";
import Pip from "../components/Pip";

interface Turn {
  role: "you" | "pip" | "cue";
  text: string;
}

/** What to show while streaming: hide the machine block until it's parsed. */
function visibleText(s: string): string {
  const idx = [s.indexOf("[instrument]"), s.indexOf("```instrument")].filter((n) => n >= 0);
  const cut = idx.length ? s.slice(0, Math.min(...idx)) : s;
  return cut.replaceAll("[/instrument]", "").trimEnd();
}

/** Replace the text of the most recent pip turn (cues may follow it). */
function withLastPip(turns: Turn[], text: string): Turn[] {
  const copy = [...turns];
  for (let i = copy.length - 1; i >= 0; i--) {
    if (copy[i].role === "pip") {
      copy[i] = { role: "pip", text };
      break;
    }
  }
  return copy;
}

export default function Talk({ engine }: { engine: EngineState }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);

  const state = useMemo(() => stateContext(engine.snapshot), [engine.snapshot]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  const push = (t: Turn) => setTurns((cur) => [...cur, t]);

  /** Stream a reply into a new pip turn; returns the accumulated text. */
  async function stream(display: string, modelInput: string, system: string, numPredict: number): Promise<string> {
    push({ role: "you", text: display });
    push({ role: "pip", text: "" });
    setBusy(true);
    abort.current = new AbortController();
    let acc = "";
    try {
      await api.streamChat([{ role: "user", content: modelInput }], {
        system,
        numPredict,
        onToken: (tok) => {
          acc += tok;
          setTurns((cur) => {
            const copy = [...cur];
            copy[copy.length - 1] = { role: "pip", text: visibleText(acc) };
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
    }
    return acc;
  }

  /** Strip the machine block, file any project/requests, and add cue lines. */
  async function applyInstrument(text: string, replaceLastWithClean: boolean) {
    const { clean, inst, ok } = parseInstrument(text);

    if (!ok) {
      const low = text.toLowerCase();
      if (["request added", "added a request", "added that", "filed", "created a project"].some((s) => low.includes(s))) {
        push({ role: "cue", text: "the model claimed a change but sent no instrument block — try /new <title> or /plan <goal>" });
      }
      if (replaceLastWithClean) {
        setTurns((cur) => {
          const copy = [...cur];
          for (let i = copy.length - 1; i >= 0; i--) {
            if (copy[i].role === "pip") {
              if (!copy[i].text.trim()) {
                copy[i] = {
                  role: "pip",
                  text: "(no reply — the model returned only hidden reasoning. Raise the token budget or switch models in Settings.)",
                };
              }
              break;
            }
          }
          return copy;
        });
      }
      return;
    }

    const created: string[] = [];
    let projectId = "";
    try {
      for (const p of inst.projects) {
        const title = p.title?.trim();
        if (!title) continue;
        const res = await api.createProject(title, p.description ?? "");
        projectId = res.project?.id ?? projectId;
        push({ role: "cue", text: `created project “${title}”` });
        created.push(title);
      }
      const reqs = inst.requests.filter((r) => r.title?.trim());
      if (reqs.length) {
        await api.createRequests(
          reqs.map((r) => ({ project_id: r.project_id?.trim() || projectId, title: r.title.trim() })),
        );
        for (const r of reqs) push({ role: "cue", text: `created a request titled “${r.title.trim()}”` });
        created.push(`${reqs.length} request${reqs.length === 1 ? "" : "s"}`);
      }
      engine.refresh();
    } catch (e) {
      push({ role: "cue", text: `could not file work: ${e instanceof Error ? e.message : String(e)}` });
    }

    if (replaceLastWithClean) {
      const shown = clean.trim() || (created.length ? `Done — filed ${created.join(", ")}.` : "");
      setTurns((cur) => withLastPip(cur, shown));
    }
  }

  async function fileRequest(projectId: string, title: string) {
    try {
      await api.createRequests([{ project_id: projectId, title }]);
      push({ role: "cue", text: `created a request titled “${title}”` });
      engine.refresh();
    } catch (e) {
      push({ role: "cue", text: `could not file request: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  async function runCommand(q: string) {
    const rest = q.slice(1).trim();
    const sp = rest.indexOf(" ");
    const verb = (sp < 0 ? rest : rest.slice(0, sp)).toLowerCase();
    const arg = sp < 0 ? "" : rest.slice(sp + 1).trim();

    if (verb === "new" || verb === "add" || verb === "request") {
      let pid = "";
      let title = arg;
      const bar = arg.indexOf("|");
      if (bar >= 0) {
        pid = arg.slice(0, bar).trim();
        title = arg.slice(bar + 1).trim();
      }
      if (!title) {
        push({ role: "you", text: q });
        push({ role: "cue", text: "usage: /new <title>  or  /new <project-id> | <title>" });
        return;
      }
      push({ role: "you", text: q });
      await fileRequest(pid, title);
      return;
    }

    if (verb === "plan") {
      if (!arg) {
        push({ role: "you", text: q });
        push({ role: "cue", text: "usage: /plan <goal>" });
        return;
      }
      const text = await stream(q, planPrompt(arg, state), talkSystem + instrumentInstruction, 700);
      await applyInstrument(text, true);
      return;
    }

    if (verb === "run") {
      if (!arg) {
        push({ role: "you", text: q });
        push({ role: "cue", text: "usage: /run <todo-id>" });
        return;
      }
      push({ role: "you", text: q });
      push({ role: "cue", text: `running agent on ${arg}…` });
      try {
        const out = await api.run(arg);
        const msgs = out.thread.messages;
        push({ role: "cue", text: msgs.length ? msgs[msgs.length - 1].text : "done." });
        engine.refresh();
      } catch (e) {
        push({ role: "cue", text: `run failed: ${e instanceof Error ? e.message : String(e)}` });
      }
      return;
    }

    if (verb === "clear") {
      setTurns([]);
      return;
    }

    push({ role: "you", text: q });
    push({ role: "cue", text: "unknown command — try /new <title>, /plan <goal>, /run <todo-id>, /clear" });
  }

  async function send(prompt?: string) {
    const q = (prompt ?? input).trim();
    if (!q || busy) return;
    setInput("");
    setErr(null);

    if (q.startsWith("/")) return runCommand(q);

    const fast = parseNewRequest(q);
    if (fast) {
      push({ role: "you", text: q });
      await fileRequest("", fast);
      return;
    }

    let system = talkSystem + "\n\n" + state;
    if (wantsInstrument(q)) system += instrumentInstruction;
    const text = await stream(q, q, system, 512);
    await applyInstrument(text, true);
  }

  return (
    <div className="chat">
      <div className="chat-scroll" ref={scroller}>
        {turns.length === 0 ? (
          <div className="chat-empty">
            <Pip />
            <h2 className="rainbow-text" style={{ fontSize: 26 }}>Ask Pip</h2>
            <p className="muted">
              Ask about your projects, or tell Pip to plan and file work. Commands:{" "}
              <span className="mono">/new</span> <span className="mono">/plan</span> <span className="mono">/run</span> <span className="mono">/clear</span>
            </p>
            <div className="toolbar" style={{ justifyContent: "center" }}>
              {["What should I work on next?", "Summarize my open requests", "/plan launch the store page"].map((q) => (
                <button key={q} className="btn btn-sm" onClick={() => void send(q)}>{q}</button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((t, i) =>
            t.role === "cue" ? (
              <div key={i} className="cue-line">✦ {t.text}</div>
            ) : (
              <div key={i} className={`turn ${t.role}`}>
                <div className="av">{t.role === "pip" ? <Mark className="mark" /> : <span className="mono" style={{ fontSize: 12 }}>you</span>}</div>
                <div className="bubble">
                  {t.text}
                  {t.role === "pip" && busy && i === turns.length - 1 ? <span className="blink">▍</span> : null}
                </div>
              </div>
            ),
          )
        )}
        {err ? <div className="panel pad" style={{ color: "var(--ember)", maxWidth: 720 }}>{err}</div> : null}
      </div>

      <div className="composer">
        <textarea
          value={input}
          placeholder="Ask Pip, or /plan <goal> · /new <title>…  (⏎ to send)"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        {busy ? (
          <button className="btn" onClick={() => abort.current?.abort()}>Stop</button>
        ) : (
          <button className="btn btn-primary" onClick={() => void send()} disabled={!input.trim()}>Send</button>
        )}
      </div>
    </div>
  );
}
