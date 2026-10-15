import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import { stateContext, talkSystem } from "../lib/instrument";
import Mark from "../components/Mark";
import Pip from "../components/Pip";
import HoldButton from "../components/HoldButton";

interface Turn {
  role: "you" | "pip" | "tool" | "cue";
  text: string;
  tool?: string;
  running?: boolean;
  id?: number;
}

const TOOL_ICON: Record<string, string> = {
  create_project: "▣",
  create_request: "▸",
  plan: "✦",
  run_task: "⚙",
};
const TOOL_STATUS: Record<string, string> = {
  plan: "planning",
  run_task: "working",
  create_request: "filing a request",
  create_project: "creating a project",
};

export default function Talk({ engine }: { engine: EngineState }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("thinking");
  const [err, setErr] = useState<string | null>(null);
  const [automode, setAutomode] = useState(() => localStorage.getItem("ptype.automode") === "1");
  const scroller = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const pipId = useRef<number | null>(null); // id of the bubble we stream prose into
  const seq = useRef(0);

  const state = useMemo(() => stateContext(engine.snapshot), [engine.snapshot]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, status]);
  useEffect(() => {
    localStorage.setItem("ptype.automode", automode ? "1" : "0");
  }, [automode]);

  async function send(prompt?: string) {
    const q = (prompt ?? input).trim();
    if (!q || busy) return;
    setInput("");
    setErr(null);
    if (q === "/clear") {
      setTurns([]);
      return;
    }

    const hist = turns
      .filter((t) => t.role === "you" || t.role === "pip")
      .map((t) => ({ role: t.role === "you" ? "user" : "assistant", content: t.text }));

    setTurns((cur) => [...cur, { role: "you", text: q }]);
    setBusy(true);
    setStatus("thinking");
    pipId.current = null;
    abort.current = new AbortController();

    try {
      await api.streamTools([...hist, { role: "user", content: q }], {
        system: talkSystem + "\n\n" + state,
        automode,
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

  return (
    <div className="chat">
      <div className="chat-scroll" ref={scroller}>
        {turns.length === 0 ? (
          <div className="chat-empty">
            <Pip />
            <h2 className="rainbow-text" style={{ fontSize: 26 }}>Ask Pip</h2>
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
            if (t.role === "tool")
              return (
                <div key={i} className="tool-card">
                  <span className="ic">{TOOL_ICON[t.tool ?? ""] ?? "◆"}</span>
                  <div className="body">
                    <div className="name">{t.tool ?? "action"}</div>
                    <div className="lbl">{t.text}</div>
                  </div>
                  <span className="st">{t.running ? <span className="spinner" /> : "✓"}</span>
                </div>
              );
            return (
              <div key={i} className={`turn ${t.role}`}>
                <div className="av">{t.role === "pip" ? <Mark className="mark" /> : <span className="mono" style={{ fontSize: 12 }}>you</span>}</div>
                <div className="bubble">
                  {t.text}
                  {t.role === "pip" && busy && i === turns.length - 1 ? <span className="blink">▍</span> : null}
                </div>
              </div>
            );
          })
        )}

        {showThinking ? (
          <div className="thinking">
            <span className="spinner lg" />
            <span className="lbl">{status}…</span>
          </div>
        ) : null}

        {err ? <div className="panel pad" style={{ color: "var(--ember)", maxWidth: 720 }}>{err}</div> : null}
      </div>

      <div className="composer">
        <HoldButton on={automode} onToggle={() => setAutomode((v) => !v)} />
        <textarea
          value={input}
          disabled={busy}
          placeholder={busy ? "Pip is working…" : "Ask Pip, or tell it to do something…  (⏎ to send)"}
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
