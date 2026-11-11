import WelcomeMatrix from "./WelcomeMatrix";

/** First-open only. A quiet welcome: the site's matrix scene above, one line
 *  about the app, and a single way in. Name capture and legal links live in
 *  Settings. */

export default function Onboarding({ onDone }: { onDone: () => void }) {
  return (
    <div className="modal-backdrop onboarding-backdrop">
      <div className="modal panel onboarding-modal" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
        <div className="onboarding-art">
          <WelcomeMatrix />
        </div>

        <div className="onboarding-copy">
          <h2 id="onboarding-title">Welcome to Typecode</h2>
          <p>
            A local-first console for agentic work. Ask for something and agents file it, build
            it, and verify it on your machine.
          </p>
          <button className="btn btn-primary onboarding-go" type="button" onClick={onDone}>
            Get started
          </button>
        </div>
      </div>
    </div>
  );
}
