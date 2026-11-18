"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/** A small scroll chapter between the hero and the loop: the Typecode matrix
 *  emits the word “Typecode”, which slides right while cycling through the
 *  site's cuts, then settles into the light italic before the loop begins. */
const BLUES = ["#2b4976", "#33568c", "#42679f", "#5279b4", "#6a93d2"];
const T_CELLS = [
  [0, 0],
  [1, 0],
  [2, 0],
  [1, 1],
  [1, 2],
];
const FACES: Array<{ family: string; style: CSSProperties; key: string }> = [
  {
    key: "rest",
    family: "var(--font-accent)",
    style: { fontFamily: "var(--font-accent)", fontStyle: "italic", fontWeight: 400, letterSpacing: "-0.03em", fontSize: "clamp(54px, 8vw, 96px)" },
  },
  {
    key: "sans-bold",
    family: "var(--font-sans)",
    style: { fontFamily: "var(--font-sans)", fontStyle: "normal", fontWeight: 700, letterSpacing: "-0.05em", fontSize: "clamp(50px, 7.4vw, 88px)" },
  },
  {
    key: "mono",
    family: "var(--font-mono)",
    style: { fontFamily: "var(--font-mono)", fontStyle: "normal", fontWeight: 500, letterSpacing: "0.02em", textTransform: "uppercase", fontSize: "clamp(34px, 5.2vw, 62px)" },
  },
  {
    key: "sans-regular",
    family: "var(--font-accent)",
    style: { fontFamily: "var(--font-accent)", fontStyle: "normal", fontWeight: 400, letterSpacing: "-0.02em", fontSize: "clamp(52px, 7.8vw, 92px)" },
  },
  {
    key: "sans-light",
    family: "var(--font-sans)",
    style: { fontFamily: "var(--font-sans)", fontStyle: "normal", fontWeight: 300, letterSpacing: "-0.04em", fontSize: "clamp(54px, 8vw, 96px)" },
  },
];

export default function TypecodeIntro() {
  const ref = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const visible = useRef(false);
  const [face, setFace] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (m.matches) setReduced(true);
  }, []);

  // Scroll progress → --p. The title, mark and glow all read this one value.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      progress.current = 1;
      el.style.setProperty("--p", "1");
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const total = el.offsetHeight - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -el.getBoundingClientRect().top / total)) : 0;
      progress.current = p;
      el.style.setProperty("--p", p.toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduced]);

  // Flicker only while the title is actually travelling.
  useEffect(() => {
    if (reduced) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      visible.current = entry.isIntersecting;
    }, { threshold: 0.2 });
    io.observe(el);
    const timer = window.setInterval(() => {
      if (!visible.current) return;
      const p = progress.current;
      if (p > 0.08 && p < 0.76) {
        setFace((n) => (n + 1) % FACES.length);
      } else if (p >= 0.76) {
        setFace(0);
      }
    }, 190);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, [reduced]);

  return (
    <section className="intro" ref={ref} aria-label="Typecode — a local-first console">
      <div className="intro-pin">
        <div className="intro-glow" aria-hidden="true" />
        <div className="intro-stage">
          <div className="intro-mark" aria-hidden="true">
            {Array.from({ length: 9 }, (_, i) => {
              const r = Math.floor(i / 3);
              const c = i % 3;
              const lit = T_CELLS.findIndex(([tc, tr]) => tc === c && tr === r);
              return (
                <span
                  key={i}
                  style={{
                    animationDelay: `${i * -0.42}s`,
                    background: lit >= 0 ? BLUES[lit] : undefined,
                  }}
                />
              );
            })}
          </div>
          <div
            className="intro-word"
            style={{ ...FACES[face].style, fontFamily: FACES[face].family }}
          >
            Typecode
          </div>
        </div>
      </div>
    </section>
  );
}
