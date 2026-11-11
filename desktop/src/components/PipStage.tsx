import PixelPip, { type PipAction, type PipState } from "./PixelPip";

/**
 * Pip's small stage on the prompt bar. The sprite anchors to the right of the
 * composer; the old idle scenes are gone so the console stays quiet.
 */
export default function PipStage({
  state,
  celebrate,
  enabled = true,
  action = null,
}: {
  state: PipState;
  celebrate?: boolean;
  enabled?: boolean;
  action?: PipAction | null;
}) {
  if (!enabled) return null;
  return (
    <div className="pip-stage" aria-hidden="true">
      <div className="pip-slot">
        <PixelPip state={state} size={28} celebrate={celebrate} action={action} />
      </div>
    </div>
  );
}
