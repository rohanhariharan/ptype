import { useEffect, useState } from "react";
import { compilePolicy, POLICY_QUESTIONS, type AutonomyPolicy } from "../lib/autonomy";

/**
 * The autonomous policy: a short set of choices that define what the loop may
 * start, when it stops, and how it behaves when a step fails. The answers
 * compile into the fixed scenario prompts below.
 */

export default function AutonomyPolicyModal({
  initial,
  onSave,
  onClose,
}: {
  initial?: AutonomyPolicy | null;
  onSave: (policy: AutonomyPolicy) => void;
  onClose: () => void;
}) {
  const [answers, setAnswers] = useState<Partial<AutonomyPolicy>>(initial ?? {});
  const [note, setNote] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const answered = POLICY_QUESTIONS.filter((q) => answers[q.id]).length;
  const done = answered === POLICY_QUESTIONS.length;
  const compiled = done ? compilePolicy(answers as AutonomyPolicy) : null;

  function save() {
    if (!done) {
      setNote(true);
      return;
    }
    onSave(answers as AutonomyPolicy);
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel policy-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{initial ? "Edit policy" : "Autonomous policy"}</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="policy-body">
          <p className="policy-lede">
            Autonomy needs a definition. These answers decide what Typecode may start, what counts as
            finished, and when it stops to ask. Each answer compiles into a fixed prompt for the loop.
          </p>

          <div className="policy-progress">
            <div className="policy-blocks" aria-hidden="true">
              {POLICY_QUESTIONS.map((q, i) => (
                <i key={q.id} className={i < answered ? "on" : ""} />
              ))}
            </div>
            <span className="policy-count">
              {answered} / {POLICY_QUESTIONS.length} answered
            </span>
          </div>

          {POLICY_QUESTIONS.map((q, i) => (
            <section className="policy-q" key={q.id}>
              <div className="policy-q-head">
                <span className="policy-num">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{q.label}</h3>
                  <p className="policy-hint">{q.hint}</p>
                </div>
              </div>

              <div className="policy-opts" role="radiogroup" aria-label={q.label}>
                {q.options.map((option) => (
                  <button
                    key={option.id}
                    className={`policy-opt${answers[q.id] === option.id ? " on" : ""}`}
                    role="radio"
                    aria-checked={answers[q.id] === option.id}
                    onClick={() => {
                      setAnswers((cur) => ({ ...cur, [q.id]: option.id }));
                      setNote(false);
                    }}
                  >
                    <i className="policy-dot" />
                    <span className="policy-opt-text">
                      <b>{option.label}</b>
                      <span>{option.desc}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}

          <div className="policy-preview">
            <button
              className="policy-preview-toggle"
              onClick={() => setShowPreview((v) => !v)}
              disabled={!done}
              aria-expanded={showPreview}
            >
              <span>{showPreview ? "Hide compiled prompts" : "Show compiled prompts"}</span>
              <span className="policy-preview-meta">
                {done ? "6 scenarios + writer" : "answer all six first"}
              </span>
            </button>

            {showPreview && compiled ? (
              <div className="policy-preview-body">
                <div className="policy-preview-group">
                  <h4>System contract</h4>
                  <pre>{compiled.system}</pre>
                </div>

                {compiled.scenarios.map((scenario) => (
                  <div className="policy-preview-group" key={scenario.id}>
                    <h4>
                      {scenario.title}
                      <span>{scenario.when}</span>
                    </h4>
                    <pre>{scenario.prompt}</pre>
                  </div>
                ))}

                <div className="policy-preview-group">
                  <h4>
                    Writer model
                    <span>Used when a smaller model writes the next prompt.</span>
                  </h4>
                  <pre>{compiled.writer}</pre>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="policy-foot">
          {note && !done ? (
            <span className="policy-note">Answer every question to save the policy.</span>
          ) : null}
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary btn-sm" onClick={save} disabled={!done}>
            Save policy
          </button>
        </div>
      </div>
    </div>
  );
}
