import { useEffect, useState } from "react";
import type { AskQuestion } from "../lib/types";

/** The composer is replaced by this island while Pip is waiting on a decision.
 *  One question at a time, short options, the same quiet glass as the composer. */
export default function AskIsland({
  set,
  index,
  answers,
  draft,
  busy,
  error,
  onDraft,
  onChoose,
  onBack,
  onNext,
  onCancel,
}: {
  set: { id: string; questions: AskQuestion[] };
  index: number;
  answers: Record<string, string>;
  draft: string;
  busy: boolean;
  error: string | null;
  onDraft: (value: string) => void;
  onChoose: (value: string) => void;
  onBack: () => void;
  onNext: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const question = set.questions[index];
  const [custom, setCustom] = useState(false);

  // A saved answer that is not one of the listed options means the person
  // already chose "Something else"; a free-form question is always custom.
  useEffect(() => {
    if (!question) return;
    const saved = answers[question.id] ?? "";
    setCustom(question.options.length === 0 || (!!saved && !question.options.includes(saved)));
    // Only when the question changes; choosing "Something else" and clearing
    // the saved value must keep the open field visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id]);

  if (!question) return null;

  const saved = answers[question.id] ?? "";
  const customValue = custom ? draft || saved : saved;
  const value = custom ? customValue : saved;
  const canContinue = !!value.trim();
  const last = index === set.questions.length - 1;

  function chooseElse() {
    setCustom(true);
    onChoose("");
    onDraft("");
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || busy) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (question.options.length) {
        const i = e.key.toUpperCase().charCodeAt(0) - 65;
        if (i >= 0 && i < question.options.length) {
          e.preventDefault();
          setCustom(false);
          onChoose(question.options[i]);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [question, canContinue, busy, onChoose, onNext]);

  return (
    <div className="question-float" role="dialog" aria-label="Pip asks a question">
      <div className="q-head">
        <span className="q-kicker">Pip asks</span>
        <div
          className="q-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={set.questions.length}
          aria-valuenow={index + 1}
          aria-label={`Question ${index + 1} of ${set.questions.length}`}
        >
          <i style={{ width: `${((index + 1) / set.questions.length) * 100}%` }} />
        </div>
        <button className="q-cancel" type="button" onClick={onCancel} aria-label="Cancel this turn" title="Cancel this turn">
          ✕
        </button>
      </div>

      <div className="q-question">{question.question}</div>

      {question.options.length ? (
        <div className="q-options">
          {question.options.map((option, i) => (
            <button
              key={option}
              type="button"
              className={`q-option${!custom && saved === option ? " on" : ""}`}
              onClick={() => {
                setCustom(false);
                onChoose(option);
              }}
            >
              <span className="q-key">{String.fromCharCode(65 + i)}</span>
              <span className="q-option-text">{option}</span>
              {!custom && saved === option ? <span className="q-check" aria-hidden="true">✓</span> : null}
            </button>
          ))}
          <button
            type="button"
            className={`q-option q-else${custom ? " on" : ""}`}
            onClick={chooseElse}
          >
            <span className="q-key">…</span>
            <span className="q-option-text">Something else</span>
            {custom ? <span className="q-check" aria-hidden="true">✓</span> : null}
          </button>
        </div>
      ) : null}

      {custom ? (
        <input
          className="q-input q-else-input"
          autoFocus
          value={customValue}
          onChange={(e) => {
            const next = e.target.value;
            onDraft(next);
            if (question.options.length) onChoose(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (canContinue && !busy) void onNext();
            }
          }}
          placeholder="Type your answer…"
          aria-label={question.question}
        />
      ) : null}

      {error ? <div className="q-error">{error}</div> : null}

      <div className="q-foot">
        {index > 0 ? (
          <button className="q-back" type="button" onClick={onBack} disabled={busy}>
            Back
          </button>
        ) : (
          <span />
        )}
        <button
          className="btn btn-primary btn-sm"
          type="button"
          disabled={!canContinue || busy}
          onClick={() => void onNext()}
        >
          {busy ? "Sending…" : last ? "Send answers" : "Next"}
        </button>
      </div>
    </div>
  );
}
