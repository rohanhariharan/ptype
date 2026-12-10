"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Word-by-word rise, after ReactBits' SplitText. No blur, no gradient:
 * each word is clipped by its own overflow box and slides up into place
 * once the element is on screen.
 */
export default function SplitWords({
  text,
  className,
  delay = 0,
  stagger = 0.055,
}: {
  text: string;
  className?: string;
  delay?: number;
  stagger?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    (window as unknown as { __ptypeAnim?: boolean }).__ptypeAnim = true;

    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof IntersectionObserver === "undefined"
    ) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <span ref={ref} className={className} data-shown={shown ? "true" : "false"}>
      {text.split(" ").map((word, i, all) => (
        <span key={`${word}-${i}`}>
          <span className="v2-word">
            <span
              className="v2-word-in"
              style={{ transitionDelay: `${delay + i * stagger}s` }}
            >
              {word}
            </span>
          </span>
          {i < all.length - 1 ? " " : null}
        </span>
      ))}
    </span>
  );
}
