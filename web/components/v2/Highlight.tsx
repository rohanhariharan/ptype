"use client";

import { useEffect, useRef } from "react";
import s from "./Highlight.module.css";

/**
 * A flat rounded block that wipes in behind one word as it comes into view,
 * then the word inverts against it. No gradient, no glow: one fill, one edge.
 */
export default function Highlight({
  children,
  tone = "dark",
}: {
  children: React.ReactNode;
  tone?: "dark" | "light";
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.dataset.lit = "true";
      return;
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.dataset.lit = "true";
          io.disconnect();
        }
      },
      { threshold: 0.55 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <span ref={ref} className={s.mark} data-lit="false" data-tone={tone}>
      <span className={s.bg} aria-hidden="true" />
      <span className={s.text}>{children}</span>
    </span>
  );
}
