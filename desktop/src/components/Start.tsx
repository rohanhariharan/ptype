import { useState, type FormEvent } from "react";

/** The quiet start surface: a live 3×3 motif, the person's name, one prompt,
 *  and the new-tab shortcut. Onboarding and legal links live elsewhere now. */
function MotifPulse() {
  return (
    <div className="motif-pulse" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} style={{ animationDelay: `${i * -0.9}s` }} />
      ))}
    </div>
  );
}

function StartPrompt({ onStart }: { onStart: (prompt: string) => void }) {
  const [value, setValue] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    const prompt = value.trim();
    if (!prompt) return;
    onStart(prompt);
    setValue("");
  }

  return (
    <form className="start-prompt" onSubmit={submit}>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Ask Pip to build something…"
        aria-label="Ask Pip to build something"
      />
      <button className="send-round" type="submit" disabled={!value.trim()} aria-label="Start with Pip">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
      </button>
    </form>
  );
}

export default function Start({
  name,
  onNewTab,
  onStart,
}: {
  name: string;
  onNewTab: () => void;
  onStart: (prompt: string) => void;
}) {
  return (
    <div className="start-page">
      <div className="start-stack">
        <MotifPulse />
        <button className="start-new" onClick={onNewTab} aria-label="New tab (Command N)">
          <kbd>⌘</kbd>
          <kbd>N</kbd>
          <span>new tab</span>
        </button>

        <h1 className="start-greeting">
          Ready to build something{name ? `, ${name}` : ""}?
        </h1>

        <StartPrompt onStart={onStart} />
      </div>
    </div>
  );
}
