"use client";

import { useEffect, useRef, useState } from "react";
import s from "./RoleTicker.module.css";

/* The five faces from the app, in their own colours. SDET wears the Tester's
   violet; Genius wears the Critic's rose. */
const ROLES = [
  { article: "an", name: "Intern", color: "#b45309" },
  { article: "an", name: "SDET", color: "#7c3aed" },
  { article: "a", name: "Researcher", color: "#1d4ed8" },
  { article: "a", name: "Genius", color: "#be123c" },
];

const FINAL = { article: "a", name: "whole team", color: "#12120f" };

/**
 * One role at a time, as a giant @mention. It steps through the team once,
 * then settles on the whole team at a smaller size.
 */
export default function RoleTicker() {
  const ref = useRef<HTMLParagraphElement>(null);
  const [step, setStep] = useState(0);
  const [started, setStarted] = useState(false);
  const done = step >= ROLES.length;
  const role = done ? FINAL : ROLES[step];

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStep(ROLES.length);
      return;
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setStarted(true);
          io.disconnect();
        }
      },
      { threshold: 0.45 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!started || done) return;
    const timer = setTimeout(() => setStep((n) => n + 1), 2100);
    return () => clearTimeout(timer);
  }, [started, done, step]);

  return (
    <p
      ref={ref}
      className={s.line}
      data-final={done ? "true" : "false"}
      aria-live="off"
    >
      <span className={s.flank}>{role.article}</span>

      <span
        key={done ? "final" : step}
        className={s.chip}
        style={{ "--role": role.color } as React.CSSProperties}
      >
        <span className={s.block} aria-hidden="true" />
        <span className={s.text}>
          {!done && (
            <span className={s.at} aria-hidden="true">
              @
            </span>
          )}
          {role.name}
        </span>
      </span>

      <span className={s.flank}>at your fingertips</span>
    </p>
  );
}
