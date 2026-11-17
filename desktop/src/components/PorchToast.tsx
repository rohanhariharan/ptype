import type { PorchRequest as Knocking } from "../lib/types";

/**
 * The knock. Someone on the network asked to join the Porch, and the only
 * decision that matters is a yes or a no — so the card holds nothing else: a
 * face, a handle, and the two answers underneath.
 */
export default function PorchToast({
  request,
  onAllow,
  onDeny,
  busy,
}: {
  request: Knocking;
  onAllow: () => void;
  onDeny: () => void;
  busy: boolean;
}) {
  return (
    <div className="porch-toast" role="alertdialog" aria-label={`@${request.handle} wants to join`}>
      <div className="porch-who">
        <span className="porch-avatar" style={{ background: `hsl(${request.hue} 58% 80%)` }} aria-hidden="true">
          {request.initials}
        </span>
        <p className="porch-line">
          <b>@{request.handle}</b> wants to join
        </p>
      </div>
      <div className="porch-actions">
        <button className="porch-deny" type="button" onClick={onDeny} disabled={busy}>
          Deny
        </button>
        <button className="porch-allow" type="button" onClick={onAllow} disabled={busy}>
          Allow
        </button>
      </div>
    </div>
  );
}
