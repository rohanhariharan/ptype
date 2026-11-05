import { useState, type FormEvent } from "react";
import { LegalModal, type LegalKind } from "./Legal";

/** First-open only. The name stays local; the legal links live here once and
 *  then remain available under Settings → Legal. */
export default function Onboarding({ onDone }: { onDone: (name: string) => void }) {
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [legal, setLegal] = useState<LegalKind | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = name.trim().slice(0, 40);
    if (!clean || !agreed) return;
    onDone(clean);
  }

  return (
    <>
      <div className="modal-backdrop onboarding-backdrop">
        <div className="modal panel onboarding-modal" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
          <div className="onboarding-head">
            <h2 id="onboarding-title">What should I call you?</h2>
            <p>One small thing before we start. Your name stays on this device.</p>
          </div>

          <form className="onboarding-body" onSubmit={submit}>
            <label htmlFor="onboarding-name">Your name</label>
            <input
              id="onboarding-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoComplete="given-name"
              autoFocus
              placeholder="your name"
            />

            <label className="onboarding-agree">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>
                I agree to the{" "}
                <button type="button" onClick={() => setLegal("terms")}>Terms of Service</button>{" "}
                and{" "}
                <button type="button" onClick={() => setLegal("privacy")}>Privacy Policy</button>.
              </span>
            </label>

            <button className="btn btn-primary onboarding-go" type="submit" disabled={!name.trim() || !agreed}>
              Enter Typecode
            </button>
          </form>
        </div>
      </div>

      {legal ? <LegalModal kind={legal} onClose={() => setLegal(null)} /> : null}
    </>
  );
}
