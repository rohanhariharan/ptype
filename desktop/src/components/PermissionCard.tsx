import { useEffect } from "react";
import type { PermissionAsk } from "../lib/types";

/** The composer is replaced by this card while Pip waits for a yes. Same quiet
 *  glass as the question island: what the tool is, then three ways to answer.
 *  Allow covers the rest of this turn, Always allow saves a rule for the
 *  project, Deny drops the call. */
export default function PermissionCard({
  ask,
  busy,
  error,
  onDecide,
}: {
  ask: PermissionAsk;
  busy: boolean;
  error: string | null;
  onDecide: (decision: "allow" | "always" | "deny") => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || busy) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onDecide("deny");
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        onDecide("allow");
        return;
      }
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      const key = e.key.toLowerCase();
      if (key === "a") {
        e.preventDefault();
        onDecide("allow");
      } else if (key === "w") {
        e.preventDefault();
        onDecide("always");
      } else if (key === "d") {
        e.preventDefault();
        onDecide("deny");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onDecide]);

  return (
    <div className="permission-float" role="dialog" aria-label="Permission request">
      <p className="p-title">Pip is asking for permission to use a tool.</p>

      <div className="p-body">
        <div className="p-tool">
          <span className="p-name">{ask.title}</span>
          {ask.hint ? <span className="p-hint">{ask.hint}</span> : null}
        </div>
        <pre className="p-detail">{ask.detail}</pre>
      </div>

      {error ? <div className="p-error">{error}</div> : null}

      <div className="p-actions">
        <button className="p-btn p-allow" type="button" disabled={busy} onClick={() => onDecide("allow")}>
          {busy ? "Sending…" : "Allow"}
        </button>
        <button className="p-btn p-always" type="button" disabled={busy} onClick={() => onDecide("always")}>
          Always allow
        </button>
        <button className="p-btn p-deny" type="button" disabled={busy} onClick={() => onDecide("deny")}>
          Deny
        </button>
      </div>
    </div>
  );
}
