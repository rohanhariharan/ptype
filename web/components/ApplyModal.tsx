"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  PROCESS,
  QUALIFICATIONS,
  SKILLS,
  questionsFor,
  type ApplyTeam,
} from "@/lib/apply";
import s from "./ApplyModal.module.css";

/**
 * The application flow. The info page follows the three section sidebar, the
 * questions follow the same stepped shape as the autonomy policy modal: one
 * question at a time, choice cards with descriptions, a progress rail, and a
 * button that only moves when the answer is there.
 */

const ENDPOINT = "https://formsubmit.co/ajax/rohanhariharan1@gmail.com";
const CC = "nayakaarnav@gmail.com,adamyagupta2@gmail.com";
const TO = "rohanhariharan1@gmail.com,nayakaarnav@gmail.com,adamyagupta2@gmail.com";

const TABS = [
  ["qualifications", "Qualifications"],
  ["skills", "Skills"],
  ["process", "Process"],
] as const;

type Tab = (typeof TABS)[number][0];

export default function ApplyModal({
  role,
  team,
  teamId,
  className,
}: {
  role: string;
  team: string;
  teamId: ApplyTeam;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("qualifications");
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<"info" | "questions" | "sent">("info");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const questions = questionsFor(teamId);
  const q = questions[step];

  const answered = (question: (typeof questions)[number]) => {
    const value = (answers[question.id] ?? "").trim();
    if (!value) return false;
    if (question.kind === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    return true;
  };
  const currentOk = answered(q);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const start = () => {
    setTab("qualifications");
    setPhase("info");
    setStep(0);
    setAnswers({});
    setError(null);
    setOpen(true);
  };

  const summary = questions
    .map(
      (question, i) =>
        `Q${i + 1}. ${question.prompt}\nA${i + 1}. ${(answers[question.id] ?? "").trim()}`,
    )
    .join("\n\n");

  const mailto = `mailto:${TO}?subject=${encodeURIComponent(
    `ptype application: ${role}`,
  )}&body=${encodeURIComponent(`${summary}\n\nRole: ${role}\nTeam: ${team}`)}`;

  async function submit() {
    if (!questions.every(answered)) return;
    setSending(true);
    setError(null);

    const payload = {
      _subject: `ptype application: ${role} (${team})`,
      _template: "table",
      _captcha: "false",
      _cc: CC,
      _replyto: answers.q3 ?? "",
      role,
      team,
      name: answers.q2 ?? "",
      email: answers.q3 ?? "",
      school: answers.q4 ?? "",
      answers: summary,
    };

    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { success?: string | boolean };
      if (!res.ok || data.success === "false" || data.success === false) throw new Error("send failed");
      setPhase("sent");
    } catch {
      setError("We could not send that. You can email the answers instead.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={start}>
        Apply
      </button>

      {open
        ? createPortal(
        <div
          className={s.overlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className={s.dialog} role="dialog" aria-modal="true" aria-labelledby="apply-title">
            <header className={s.head}>
              <div>
                <p className={s.kicker}>Application</p>
                <h2 className={s.title} id="apply-title">
                  {role}
                </h2>
                <p className={s.sub}>{team} team</p>
              </div>
              <button
                ref={closeRef}
                type="button"
                className={s.close}
                onClick={() => setOpen(false)}
                aria-label="Close application"
              >
                Close
              </button>
            </header>

            {phase === "info" ? (
              <div className={s.body}>
                <nav className={s.side} aria-label="Application sections">
                  {TABS.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`${s.tab}${tab === id ? ` ${s.tabOn}` : ""}`}
                      aria-current={tab === id ? "true" : undefined}
                      onClick={() => setTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>

                <div className={s.panel}>
                  {tab === "qualifications" ? (
                    <div>
                      <p className={s.panelKicker}>Qualifications</p>
                      <div className={s.note}>
                        <span className={s.noteLabel}>Unpaid</span>
                        <p>
                          Every role is unpaid. We have no revenue yet. We will sign the paperwork
                          for school credit where your school offers it.
                        </p>
                      </div>
                      <ul className={s.list}>
                        {QUALIFICATIONS.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {tab === "skills" ? (
                    <div>
                      <p className={s.panelKicker}>Skills</p>
                      <p className={s.lead}>What we look for on the {team.toLowerCase()} team.</p>
                      <ul className={s.list}>
                        {SKILLS[teamId].map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {tab === "process" ? (
                    <div>
                      <p className={s.panelKicker}>Process</p>
                      <p className={s.lead}>
                        Every step is unpaid. If we invite you to a task, we do not use it in the
                        product.
                      </p>
                      <ol className={s.steps}>
                        {PROCESS.map((item, i) => (
                          <li key={item.title}>
                            <span className={s.stepNum}>{String(i + 1).padStart(2, "0")}</span>
                            <div>
                              <h3 className={s.stepTitle}>{item.title}</h3>
                              <p className={s.stepBody}>{item.body}</p>
                            </div>
                          </li>
                        ))}
                      </ol>
                      <button
                        type="button"
                        className={s.continue}
                        onClick={() => {
                          setPhase("questions");
                          setStep(0);
                        }}
                      >
                        I have read everything - Continue
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {phase === "questions" ? (
              <div className={s.flow}>
                <div className={s.progress}>
                  <span className={s.progressText}>
                    Question {step + 1} of {questions.length}
                  </span>
                  <span className={s.rail} aria-hidden="true">
                    {questions.map((question, i) => (
                      <i key={question.id} className={i <= step ? s.railOn : undefined} />
                    ))}
                  </span>
                </div>

                <div className={s.question}>
                  <h3 className={s.questionTitle}>{q.prompt}</h3>

                  {q.kind === "choice" ? (
                    <div className={s.options}>
                      {q.options?.map((option) => {
                        const on = answers[q.id] === option.label;
                        return (
                          <button
                            key={option.label}
                            type="button"
                            className={`${s.option}${on ? ` ${s.optionOn}` : ""}`}
                            onClick={() => setAnswers((cur) => ({ ...cur, [q.id]: option.label }))}
                          >
                            <span className={s.optionMark} />
                            <span>
                              <span className={s.optionTitle}>{option.label}</span>
                              <span className={s.optionDesc}>{option.desc}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : q.kind === "long" ? (
                    <textarea
                      className={s.textarea}
                      value={answers[q.id] ?? ""}
                      placeholder={q.placeholder}
                      onChange={(e) => setAnswers((cur) => ({ ...cur, [q.id]: e.target.value }))}
                    />
                  ) : (
                    <input
                      className={s.input}
                      type={q.kind === "email" ? "email" : "text"}
                      value={answers[q.id] ?? ""}
                      placeholder={q.placeholder}
                      onChange={(e) => setAnswers((cur) => ({ ...cur, [q.id]: e.target.value }))}
                    />
                  )}

                  {error ? (
                    <p className={s.error}>
                      {error} <a href={mailto}>Email the answers</a>.
                    </p>
                  ) : null}
                </div>

                <div className={s.actions}>
                  {step > 0 ? (
                    <button
                      type="button"
                      className={s.back}
                      onClick={() => setStep((n) => Math.max(0, n - 1))}
                    >
                      Back
                    </button>
                  ) : (
                    <span />
                  )}

                  {step < questions.length - 1 ? (
                    <button
                      type="button"
                      className={s.next}
                      disabled={!currentOk}
                      onClick={() => setStep((n) => n + 1)}
                    >
                      Next
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={s.next}
                      disabled={!currentOk || sending}
                      onClick={submit}
                    >
                      {sending ? "Sending..." : "Submit application"}
                    </button>
                  )}
                </div>
              </div>
            ) : null}

            {phase === "sent" ? (
              <div className={s.sent}>
                <p className={s.panelKicker}>Sent</p>
                <h3 className={s.sentTitle}>Application sent</h3>
                <p className={s.sentBody}>
                  We read every application within five working days and email you either way. If
                  you do not hear back, write to jobs@ptype.app.
                </p>
                <button type="button" className={s.next} onClick={() => setOpen(false)}>
                  Close
                </button>
              </div>
            ) : null}
          </div>
        </div>,
        document.body,
      )
        : null}
    </>
  );
}
