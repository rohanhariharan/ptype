import { useEffect, useRef, useState } from "react";
import { api, getBase } from "../lib/api";
import type { Action, SurfaceRequest } from "../lib/types";
import MarkdownSurface from "./MarkdownSurface";
import CodeSurface from "./CodeSurface";
import "./surface.css";

/** A surface the agent opens for the person: a terminal it is driving, or a
 *  browser pointed at a workspace page or a localhost app. Never in the menu —
 *  the agent opens it, and it shows up as a normal tab. */

function absolute(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const base = getBase().replace(/\/$/, "");
  return `${base}${url.startsWith("/") ? "" : "/"}${url}`;
}

function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function verdict(a: Action): "ok" | "err" | "" {
  if (a.kind !== "test") return "";
  return /fail|flag|error/i.test(a.label) ? "err" : "ok";
}

export default function Surface({ surface }: { surface?: SurfaceRequest }) {
  if (!surface) {
    return (
      <div className="surface">
        <div className="surface-empty">The agent has not opened a surface for this tab.</div>
      </div>
    );
  }
  return surface.kind === "browser" ? (
    <Browser surface={surface} />
  ) : surface.kind === "markdown" ? (
    <MarkdownSurface surface={surface} />
  ) : surface.kind === "code" ? (
    <CodeSurface surface={surface} />
  ) : (
    <Terminal surface={surface} />
  );
}

function Browser({ surface }: { surface: SurfaceRequest }) {
  const [nonce, setNonce] = useState(0);
  const url = surface.url?.trim() ? absolute(surface.url.trim()) : "";

  if (!url) {
    return (
      <div className="surface">
        <div className="surface-empty">
          The agent asked for a browser surface but gave no URL. It can pass a workspace path or a
          localhost URL.
        </div>
      </div>
    );
  }

  return (
    <div className="surface">
      <div className="surface-bar">
        <span className="surface-title">{surface.label ?? "Preview"}</span>
        <span className="surface-url" title={url}>
          {url}
        </span>
        <button className="btn btn-sm" onClick={() => setNonce((n) => n + 1)}>
          Reload
        </button>
        <button className="btn btn-sm" onClick={() => window.open(url, "_blank", "noreferrer")}>
          Open
        </button>
      </div>

      <iframe
        key={nonce}
        className="surface-frame"
        src={url}
        title={surface.label ?? "Preview"}
      />

      <div className="surface-note">
        Pages that refuse to be embedded need the Open button. Localhost and workspace pages load
        directly.
      </div>
    </div>
  );
}

function Terminal({ surface }: { surface: SurfaceRequest }) {
  const [actions, setActions] = useState<Action[]>([]);
  const [title, setTitle] = useState("");
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const stick = useRef(true);
  const todoId = surface.todo_id;

  useEffect(() => {
    if (!todoId) return;
    let alive = true;

    const load = async () => {
      try {
        const [detail, control] = await Promise.all([
          api.thread(todoId),
          api.control().catch(() => null),
        ]);
        if (!alive) return;
        setTitle(detail.thread.title);
        setActions(
          detail.thread.actions
            .filter((a) => a.kind === "shell" || a.kind === "test")
            .sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0)),
        );
        const run = control?.runs.find((r) => r.todo_id === todoId);
        setLive(run ? run.status === "running" || run.status === "queued" : false);
        setError(null);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 900);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [todoId]);

  // Follow the tail unless the person has scrolled up to read something.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => {
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    };
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [actions.length, live]);

  async function copy(a: Action) {
    try {
      await navigator.clipboard.writeText(a.result ?? "");
      setCopied(a.id ?? "");
      window.setTimeout(() => setCopied((current) => (current === (a.id ?? "") ? null : current)), 1200);
    } catch {
      /* clipboard may be blocked; the text is still on screen */
    }
  }

  return (
    <div className="surface">
      <div className="surface-bar">
        <span className="surface-title">{surface.label ?? "Terminal"}</span>
        {title ? <span className="surface-sub">{title}</span> : null}
        <span className="spacer" style={{ flex: 1 }} />
        {actions.length ? (
          <span className="surface-count">
            {actions.length} step{actions.length === 1 ? "" : "s"}
          </span>
        ) : null}
        <span className={`surface-live${live ? " on" : ""}`}>
          <span className="surface-dot" /> {live ? "live" : "idle"}
        </span>
      </div>

      <div className="surface-term" ref={scroller}>
        {!todoId ? (
          <div className="surface-empty">
            This terminal is not tied to a run. The agent can open one with a task attached.
          </div>
        ) : null}

        {error ? <div className="surface-empty">Engine: {error}</div> : null}

        {todoId && !error && actions.length === 0 ? (
          <div className="surface-wait">
            <span className="surface-caret">▌</span>
            <span>{live ? "waiting for the agent to run something…" : "no commands ran here yet."}</span>
          </div>
        ) : null}

        {actions.map((a, i) => {
          const mark = verdict(a);
          return (
            <div className="surface-entry" key={a.id ?? i}>
              <div className="surface-row">
                <span className="surface-index">{String(i + 1).padStart(2, "0")}</span>
                <span className="surface-prompt">›</span>
                <span className="surface-cmd">{a.args || a.label}</span>
                {mark ? <span className={`surface-mark ${mark}`}>{mark === "ok" ? "passed" : "failed"}</span> : null}
                <span className="surface-time">{clock(a.ts ?? Date.now())}</span>
              </div>

              <div className="surface-outwrap">
                <pre className="surface-out">{a.result || "…"}</pre>
                {a.result ? (
                  <button className="surface-copy" onClick={() => void copy(a)} type="button">
                    {copied === (a.id ?? "") ? "copied" : "copy"}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}

        {live ? (
          <div className="surface-wait end">
            <span className="surface-caret">▌</span>
            <span>working…</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
