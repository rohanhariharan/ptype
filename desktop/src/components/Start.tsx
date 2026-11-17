import { useMemo, useState, type FormEvent } from "react";
import { ArrowUp01Icon, Folder01Icon, Globe02Icon } from "@hugeicons/core-free-icons";
import Icon from "./Icon";
import MatrixBackdrop, { BACKDROP_DEFAULTS, type BackdropOptions } from "./MatrixBackdrop";

/** The quiet start surface: the person's name, one prompt, and
 *  the new-tab shortcut. Onboarding and legal links live elsewhere now. */

const GREETINGS = [
  (name: string) => `${name}, ready to build something?`,
  (name: string) => `What are we making today, ${name}?`,
  (name: string) => `${name}, got an idea worth building?`,
  (name: string) => `Where should we start, ${name}?`,
  (name: string) => `${name}, what's on your mind?`,
  (name: string) => `Let's make something good, ${name}.`,
  (name: string) => `${name}, what should we build?`,
  (name: string) => `Another idea, ${name}?`,
];

const NEUTRAL_GREETINGS = [
  "Ready to build something?",
  "What are we making today?",
  "Got an idea worth building?",
  "Where should we start?",
  "What's on your mind?",
  "Let's make something good.",
  "What should we build?",
  "Another idea?",
];

function greetingFor(name: string): string {
  const who = name.trim();
  if (!who) return NEUTRAL_GREETINGS[Math.floor(Math.random() * NEUTRAL_GREETINGS.length)];
  return GREETINGS[Math.floor(Math.random() * GREETINGS.length)](who);
}

function StartPrompt({ onStart, placeholder }: { onStart: (prompt: string) => void; placeholder: string }) {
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
        placeholder={placeholder}
        aria-label="Ask Typecode to build something"
      />
      <button className="send-round" type="submit" disabled={!value.trim()} aria-label="Start with Typecode">
        <Icon icon={ArrowUp01Icon} size={17} />
      </button>
    </form>
  );
}

export default function Start({
  art = true,
  artOptions = BACKDROP_DEFAULTS,
  hints = true,
  placeholder = "Ask Typecode to build something…",
  name,
  onNewTab,
  onStart,
  onOpenFolder,
  onOnline,
  onPorch,
  porchOpen,
  repoError,
}: {
  /** The pixel backdrop behind the prompt. */
  art?: boolean;
  artOptions?: BackdropOptions;
  /** The shortcut row under the prompt. */
  hints?: boolean;
  placeholder?: string;
  name: string;
  onNewTab: () => void;
  onStart: (prompt: string) => void;
  onOpenFolder?: () => void;
  onOnline?: () => void;
  onPorch?: () => void;
  porchOpen?: boolean;
  repoError?: string | null;
}) {
  const greeting = useMemo(() => greetingFor(name), [name]);
  return (
    <div className="start-page">
      {art ? <MatrixBackdrop options={artOptions} /> : null}
      <div className="start-stack">
        <h1 className="start-greeting">{greeting}</h1>

        <StartPrompt onStart={onStart} placeholder={placeholder} />

        {repoError ? <p className="start-error">{repoError}</p> : null}

        {hints ? (
        <div className="start-actions">
          <button className="start-new" onClick={onNewTab} aria-label="New tab (Command N)">
            <kbd>⌘</kbd>
            <kbd>N</kbd>
            <span>new tab</span>
          </button>
          {onOpenFolder ? (
            <button className="start-new" onClick={onOpenFolder} aria-label="Open a repository">
              <Icon icon={Folder01Icon} size={14} />
              <span>open a repo</span>
            </button>
          ) : null}
          {onOnline ? (
            <button className="start-new" onClick={onOnline} aria-label="Online (Command Option O)">
              <kbd>⌘</kbd>
              <kbd>⌥</kbd>
              <kbd>O</kbd>
              <span>online</span>
            </button>
          ) : null}
          {onPorch ? (
            <button className="start-new" onClick={onPorch} aria-label="Start up a Porch">
              <Icon icon={Globe02Icon} size={14} />
              <span>{porchOpen ? "porch is open" : "start up a porch"}</span>
            </button>
          ) : null}
        </div>
        ) : null}
      </div>
    </div>
  );
}
