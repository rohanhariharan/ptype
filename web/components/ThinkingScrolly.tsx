"use client";

import { useEffect, useRef, useState } from "react";
import ThinkingCloud from "./ThinkingCloud";
import styles from "./ThinkingScrolly.module.css";

const ACTIONS = [
  { verb: "Ran", target: "node --version" },
  { verb: "Wrote", target: "index.html" },
  { verb: "Wrote", target: "styles.css" },
  { verb: "Passed", target: "UI check", status: "pass" },
];

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const between = (n: number, a: number, b: number) => clamp((n - a) / (b - a));

/** A scroll-pinned run: the thinking mark, then its actions, then the mark
 *  resolves into the Typecode 4 title. Scroll drives the scale, the reveal and
 *  the colour sweep on the 4; reduced motion gets the finished frame. */
export default function ThinkingScrolly() {
  const ref = useRef<HTMLElement>(null);
  const actionsRef = useRef(false);
  const [actionsIn, setActionsIn] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setReduced(true);
      setActionsIn(true);
      return;
    }

    let raf = 0;
    const update = () => {
      raf = 0;
      const total = el.offsetHeight - window.innerHeight;
      const p = total > 0 ? clamp(-el.getBoundingClientRect().top / total) : 0;

      const scale =
        p < 0.14
          ? 1
          : p < 0.3
            ? 1 - between(p, 0.14, 0.3) * 0.16
            : p < 0.54
              ? 0.84
              : p < 0.68
                ? 0.84 - between(p, 0.54, 0.68) * 0.14
                : 0.7;

      el.style.setProperty("--scale", scale.toFixed(3));
      el.style.setProperty("--scene-opacity", (1 - between(p, 0.68, 0.79)).toFixed(3));
      el.style.setProperty("--title-opacity", between(p, 0.72, 0.83).toFixed(3));
      el.style.setProperty("--title-y", `${((1 - between(p, 0.72, 0.83)) * 18).toFixed(1)}px`);
      el.style.setProperty("--slide", between(p, 0.74, 1).toFixed(3));
      el.style.setProperty("--gradient-opacity", (1 - between(p, 0.9, 1)).toFixed(3));

      const next = p > 0.3;
      if (next !== actionsRef.current) {
        actionsRef.current = next;
        setActionsIn(next);
      }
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
  }, []);

  return (
    <section id="thinking" className={`${styles.scrolly}${reduced ? ` ${styles.reduced}` : ""}`} ref={ref}>
      <div className={styles.stage}>
        <div className={`${styles.scene}${actionsIn ? ` ${styles.actionsIn}` : ""}`}>
          <div className={styles.thinkRow}>
            <div className={styles.mark}>
              <ThinkingCloud points={48} bare dotScale={0.042} />
            </div>
            <span className={styles.thinking}>thinking…</span>
          </div>

          <div className={styles.actions} aria-hidden={!actionsIn}>
            <div className={styles.rows}>
              {ACTIONS.map((action, i) => (
                <div className={styles.action} style={{ transitionDelay: `${i * 110}ms` }} key={action.target}>
                  <span className={styles.verb}>{action.verb}</span>
                  <span className={styles.target}>{action.target}</span>
                  {action.status ? <span className={styles.status}>{action.status}</span> : null}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={styles.title}>
          <h2>
            Typecode{" "}
            <span className={styles.fourWrap}>
              <span className={styles.four}>4</span>
              <span className={styles.fourGradient} aria-hidden="true">4</span>
            </span>
          </h2>
        </div>
      </div>
    </section>
  );
}
