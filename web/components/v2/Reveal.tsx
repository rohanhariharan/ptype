"use client";

import { useEffect, useRef, useState } from "react";

/**
 * One-shot scroll reveal, after motion-primitives' AnimatedGroup.
 * Elements start slightly low and transparent, then settle when seen.
 */
export default function Reveal({
  children,
  className,
  delay = 0,
  distance = 26,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  distance?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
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
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      data-v2-reveal={shown ? "true" : "false"}
      style={
        {
          "--reveal-distance": `${distance}px`,
          transitionDelay: `${delay}s`,
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}
