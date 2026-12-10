"use client";

import { useEffect, useRef } from "react";

/**
 * Slow drift on a still image, after Aceternity's parallax scroll.
 * Reads the element's position each frame and writes one CSS variable;
 * the image does the rest with a transform. Off on reduced motion.
 */
export default function Parallax({
  children,
  className,
  strength = 34,
}: {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const viewH = window.innerHeight || 1;
      // -1 when the element enters from below, +1 when it leaves above
      const progress = (rect.top + rect.height / 2 - viewH / 2) / (viewH / 2 + rect.height / 2);
      const clamped = Math.max(-1, Math.min(1, progress));
      el.style.setProperty("--shift", `${clamped * strength}px`);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [strength]);

  return (
    <div ref={ref} className={className} data-parallax="true">
      {children}
    </div>
  );
}
