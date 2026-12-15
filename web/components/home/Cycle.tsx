"use client";

import { useEffect, useState } from "react";
import s from "@/app/home.module.css";

/** The statement cycles its object; the last two stay as ghosts, the way the
    old lines fade under the live one. */
export default function Cycle({ phrases }: { phrases: string[] }) {
  const [state, setState] = useState({ current: 0, past: [] as number[] });

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setState(({ current, past }) => ({
        current: (current + 1) % phrases.length,
        past: [current, ...past].slice(0, 2),
      }));
    }, 3400);
    return () => window.clearInterval(timer);
  }, [phrases.length]);

  return (
    <span className={s.cycleBox}>
      <span className={s.srOnly}>your machine.</span>
      <span key={state.current} className={s.cycle} aria-hidden="true">
        {phrases[state.current]}
      </span>
      {state.past.map((index, depth) => (
        <span
          key={`${index}-${depth}`}
          className={s.ghost}
          style={{
            opacity: depth === 0 ? 0.2 : 0.07,
            top: `${1.16 * (depth + 1)}em`,
          }}
          aria-hidden="true"
        >
          {phrases[index]}
        </span>
      ))}
    </span>
  );
}
