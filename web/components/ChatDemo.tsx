"use client";

import { useEffect, useRef, useState } from "react";

/** Three short runs of the real loop. Each one plays when its panel scrolls
 *  into view; reduced-motion readers see the finished transcript. */
type Item =
  | { kind: "you"; at: number; text: string }
  | { kind: "action"; at: number; text: string }
  | { kind: "diff"; at: number; path: string; added: number; lines: string[] }
  | { kind: "test"; at: number; ok: boolean; detail: string; cmd?: string }
  | { kind: "mark"; at: number; text: string; hash?: string }
  | { kind: "note"; at: number; text: string }
  | { kind: "work"; at: number; rows: Array<{ verb: string; target: string; status?: string }> }
  | { kind: "agent"; at: number; text: string };

export type Variant = "file" | "build" | "keep" | "narration";

const SCRIPTS: Record<Variant, Item[]> = {
  file: [
    {
      kind: "you",
      at: 300,
      text: "Build a small CLI that reads my bank CSVs and prints a monthly spending report. Keep it local.",
    },
    { kind: "action", at: 1200, text: "created a project “Ledger”" },
    { kind: "action", at: 1900, text: "planned 5 requests" },
    { kind: "action", at: 2600, text: "set the result path to ~/projects/ledger" },
    { kind: "agent", at: 3400, text: "Filed. Five requests are waiting in Ledger — start with the schema." },
  ],
  build: [
    { kind: "you", at: 300, text: "Keep going. Don’t stop until the tests pass." },
    {
      kind: "work",
      at: 1100,
      rows: [
        { verb: "Read", target: "ledger/schema.sql" },
        { verb: "Wrote", target: "ledger/store.py" },
      ],
    },
    {
      kind: "diff",
      at: 2200,
      path: "ledger/store.py",
      added: 42,
      lines: [
        "+ def import_csv(path: Path) -> int:",
        "+     rows = list(csv.DictReader(path.open()))",
        "+     return store.insert(rows)",
      ],
    },
    {
      kind: "test",
      at: 3300,
      ok: false,
      detail: "FAILED tests/test_store.py::test_duplicate_row",
    },
    { kind: "work", at: 4500, rows: [{ verb: "Wrote", target: "ledger/store.py" }] },
    { kind: "test", at: 5400, ok: true, detail: "12 passed in 0.41s" },
    { kind: "agent", at: 6200, text: "Tests pass. The CLI imports all three CSVs without duplicating rows." },
  ],
  narration: [
    { kind: "you", at: 300, text: "Make the demo page and fix whatever the checks find." },
    { kind: "note", at: 1100, text: "Empty repo, so I’ll build it from scratch. Checking the toolchain first." },
    { kind: "action", at: 1900, text: "ran node --version" },
    { kind: "note", at: 2700, text: "Node 26 is available. I’ll keep it dependency-free so there’s no install step." },
    { kind: "action", at: 3500, text: "wrote index.html" },
    { kind: "action", at: 4300, text: "wrote styles.css" },
    { kind: "note", at: 5100, text: "Markup and styles are in place. Now the scroll scene." },
    { kind: "action", at: 5900, text: "wrote app.js" },
    { kind: "test", at: 6800, ok: true, cmd: "check_ui", detail: "UI check passed at 390 and 1440" },
    { kind: "note", at: 7600, text: "Built and verified. Opening it in a tab." },
  ],
  keep: [
    { kind: "you", at: 300, text: "Commit it." },
    { kind: "mark", at: 1200, text: "tester passed" },
    { kind: "mark", at: 1900, text: "committed", hash: "a1f3c2e" },
    { kind: "action", at: 2700, text: "marked the request done in Ledger" },
    { kind: "agent", at: 3500, text: "Committed. It’s in real git history, and the project is up to date." },
  ],
};

const LABELS: Record<Variant, string> = {
  file: "A demo of Typecode filing a project and planning five requests.",
  build: "A demo of an agent writing a file, failing a test, fixing it and passing.",
  keep: "A demo of a tester passing and the work being committed.",
  narration: "A demo of the agent talking between tools and verifying the page.",
};

export default function ChatDemo({
  variant,
  state,
  className,
}: {
  variant: Variant;
  state: "waiting" | "playing" | "done";
  className?: string;
}) {
  const items = SCRIPTS[variant];
  const timers = useRef<number[]>([]);
  const started = useRef(false);
  const [step, setStep] = useState(1);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (m.matches) setReduced(true);
  }, []);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  useEffect(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    if (reduced) {
      setStep(items.length);
      return;
    }
    if (state === "waiting") {
      setStep(1);
      return;
    }
    if (state === "done") {
      setStep(items.length);
      return;
    }
    if (started.current) return;
    started.current = true;
    setStep(1);
    timers.current = items.slice(1).map((item, i) =>
      window.setTimeout(() => setStep(i + 2), Math.max(0, item.at - 300)),
    );
    return () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
    };
  }, [items, reduced, state]);

  return (
    <div className={`loop-window${className ? ` ${className}` : ""}`} role="img" aria-label={LABELS[variant]}>
      <div className="loop-body">
        {items.slice(0, step).map((item, i) => {
          if (item.kind === "you")
            return (
              <div className="loop-item loop-you" key={i}>
                <div className="loop-bubble">{item.text}</div>
              </div>
            );

          if (item.kind === "work")
            return (
              <div className="loop-work" key={i}>
                <div className="loop-work-body">
                  {item.rows.map((row) => (
                    <div className="loop-work-row" key={`${row.verb}-${row.target}`}>
                      <span className="loop-work-verb">{row.verb}</span>
                      <span className="loop-work-target">{row.target}</span>
                      {row.status ? <span className="loop-work-status">{row.status}</span> : null}
                    </div>
                  ))}
                </div>
              </div>
            );

          if (item.kind === "note")
            return (
              <div className="loop-item loop-note" key={i}>
                {item.text}
              </div>
            );

          if (item.kind === "action")
            return (
              <div className="loop-item loop-action" key={i}>
                <span className="loop-arrow" aria-hidden="true">→</span>
                <span>{item.text}</span>
              </div>
            );

          if (item.kind === "diff")
            return (
              <div className="loop-item loop-diff" key={i}>
                <div className="loop-diff-head">
                  <span>{item.path}</span>
                  <span className="loop-add">+{item.added}</span>
                </div>
                <pre>
                  {item.lines.map((line) => (
                    <span className="loop-add" key={line}>
                      {line}
                      {"\n"}
                    </span>
                  ))}
                </pre>
              </div>
            );

          if (item.kind === "test")
            return (
              <div className={`loop-item loop-test ${item.ok ? "good" : "bad"}`} key={i}>
                <span className="loop-prompt" aria-hidden="true">$</span>
                <span className="loop-cmd">{item.cmd ?? "pytest"}</span>
                <span className="loop-out">{item.detail}</span>
              </div>
            );

          if (item.kind === "mark")
            return (
              <div className={`loop-item loop-mark${item.hash ? " commit" : ""}`} key={i}>
                <span aria-hidden="true">{item.hash ? "⏺" : "✓"}</span>
                <span>{item.text}</span>
                {item.hash ? <span className="loop-hash">{item.hash}</span> : null}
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
