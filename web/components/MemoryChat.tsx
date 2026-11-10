"use client";

import { useEffect, useRef, useState } from "react";

/** A single memory run: the question, the local recall, the note it found, the
 *  reindex, and the answer. Plays once when the panel reaches the viewport. */
type Item =
  | { kind: "you"; at: number; text: string }
  | { kind: "action"; at: number; text: string }
  | { kind: "card"; at: number }
  | { kind: "agent"; at: number; text: string };

const SCRIPT: Item[] = [
  { kind: "you", at: 300, text: "What did we decide about the Ledger schema?" },
  { kind: "action", at: 1200, text: "searched memory · 38 notes" },
  { kind: "action", at: 1900, text: "recalled “schema-decisions”" },
  { kind: "card", at: 2500 },
  { kind: "action", at: 3600, text: "index current · reindexed 1 changed file" },
  {
    kind: "agent",
    at: 4400,
    text: "Integer cents, and imports that never duplicate a row. That’s in schema-decisions.md — the local index is already up to date.",
  },
];

export default function MemoryChat() {
  const ref = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const [step, setStep] = useState(1);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (m.matches) {
      setReduced(true);
      setStep(SCRIPT.length);
    }
  }, []);

  useEffect(() => {
    if (reduced) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        timers.current = SCRIPT.slice(1).map((item, i) =>
          window.setTimeout(() => setStep(i + 2), Math.max(0, item.at - 300)),
        );
      },
      { threshold: 0.28, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      timers.current.forEach((t) => window.clearTimeout(t));
    };
  }, [reduced]);

  return (
    <div className="loop-window memory-window" ref={ref} role="img" aria-label="A demo of Typecode recalling a note from a local vector index and confirming it was reindexed.">
      <div className="loop-body">
        {SCRIPT.slice(0, step).map((item, i) => {
          if (item.kind === "you")
            return (
              <div className="loop-item loop-you" key={i}>
                <div className="loop-bubble">{item.text}</div>
              </div>
            );

          if (item.kind === "action")
            return (
              <div className="loop-item loop-action" key={i}>
                <span className="loop-arrow" aria-hidden="true">→</span>
                <span>{item.text}</span>
              </div>
            );

          if (item.kind === "card")
            return (
              <div className="loop-item memory-card" key={i}>
                <div className="memory-card-head">
                  <span className="memory-file">schema-decisions.md</span>
                  <span className="memory-badge">local index</span>
                </div>
                <p>Money is stored as integer cents. Imports are idempotent.</p>
                <div className="memory-card-foot">3 chunks · embedded locally · reindexed just now</div>
              </div>
            );

          return (
            <div className="loop-item loop-pip" key={i}>
              <span className="loop-avatar" aria-hidden="true">
                {Array.from({ length: 9 }, (_, n) => (
                  <i key={n} />
                ))}
              </span>
              <div className="loop-bubble">{item.text}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
