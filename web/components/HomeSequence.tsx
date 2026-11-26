"use client";

import { useEffect, useRef, useState } from "react";
import OptionWheel from "./reactbits/OptionWheel/OptionWheel";
import MetallicPaint from "./reactbits/MetallicPaint/MetallicPaint";
import Lock from "./Lock";
import styles from "./HomeSequence.module.css";

/** What ptype is for. Ends on "you", deliberately. */
const ITEMS = ["your repo", "your laptop", "your models", "your team", "your data", "you"];

/** The metal the AI tile uses. */
const METAL = {
  fontFamily: "Switzer",
  fontWeight: 700,
  color: "#eef2f8",
  density: 0.42,
  softness: 0.42,
  dispersion: 0.35,
  angle: 38,
  speed: 0.22,
  scale: 0.98,
  mouseTilt: 0.4,
  dpr: 1.5,
} as const;

type Stage = "for" | "leaving" | "ai";

/**
 * One pass, no loop: the wheel walks the list and lands on "you", then leaves
 * and "AI" takes its place. The wheel fades in on its own, so the clock starts
 * once it has settled.
 */
const T = {
  first: 900,
  step: 1050,
  dwell: 1900, // "you" alone on the wheel, long enough for the sweep
  swap: 500, // wheel gone → "AI" lands
};

export default function HomeSequence() {
  const [stage, setStage] = useState<Stage>("for");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  // the shader needs the real font and a laid-out box, so it is rebuilt once
  // the webfont has loaded rather than on first paint
  const [ready, setReady] = useState(false);
  /** inside the "ai" stage: the lock opens, shuts, then becomes the letters */
  const [lock, setLock] = useState<"shown" | "fading" | "gone">("shown");
  /** the wheel has reached "you": everything else on it clears away */
  const [landed, setLanded] = useState(false);
  const wheelRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    let alive = true;
    Promise.resolve(document.fonts?.ready).then(() => {
      requestAnimationFrame(() => {
        if (alive) setReady(true);
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (stage !== "ai") {
      setLock("shown");
      return undefined;
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setLock("gone");
      return undefined;
    }
    // the lock animates itself for 1.7s: drop, open, shut, click. Then it
    // fades and the metal letters take its place.
    setLock("shown");
    const fading = window.setTimeout(() => setLock("fading"), 2040);
    const gone = window.setTimeout(() => setLock("gone"), 2460);
    return () => {
      clearTimeout(fading);
      clearTimeout(gone);
    };
  }, [stage]);

  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStage("ai");
      return undefined;
    }

    const at = (ms: number, fn: () => void) => {
      timers.current.push(window.setTimeout(fn, ms));
    };

    const advance = () => {
      const el = wheelRef.current?.querySelector<HTMLElement>(".option-wheel");
      el?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    };

    // one advance per item, so the wheel lands on the last one, "you"
    for (let i = 0; i < ITEMS.length - 1; i++) {
      at(T.first + i * T.step, advance);
    }

    const landed = T.first + (ITEMS.length - 2) * T.step;

    at(landed + T.dwell, () => setStage("leaving"));
    at(landed + T.dwell + T.swap, () => setStage("ai"));

    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, []);

  const wheelMounted = stage === "for" || stage === "leaving";

  return (
    <div className={styles.seq} data-stage={stage} data-lock={lock}>
      <span className={styles.line} aria-hidden="true">
        <span className={styles.word}>ptype</span>
        <span className={styles.suffix}>
          <span className={styles.slot} data-on={stage === "for" || stage === "leaving"}>
            for
          </span>
          <span className={styles.slot} data-on={stage === "ai"}>
            <span
              className={styles.plate}
              data-lock={stage === "ai" && lock !== "fading" && lock !== "gone"}
              aria-hidden="true"
            />
            {stage === "ai" && lock !== "gone" ? (
              <span className={styles.lock} data-fade={lock === "fading"}>
                <Lock />
              </span>
            ) : null}
            <span className={styles.ghostText} aria-hidden="true">
              AI
            </span>
            <span
              className={styles.metalLayer}
              data-show={lock === "fading" || lock === "gone"}
              aria-hidden="true"
            >
              <MetallicPaint
                key={ready ? "ready" : "first"}
                {...METAL}
                text="AI"
                backgroundColor="transparent"
                lightMode={theme === "dark"}
              />
            </span>
          </span>
        </span>
      </span>

      {wheelMounted ? (
        <div
          className={styles.wheel}
          ref={wheelRef}
          aria-hidden="true"
          data-leaving={stage === "leaving"}
          data-landed={landed}
        >
          <OptionWheel
            items={ITEMS}
            defaultSelected={0}
            loop={false}
            draggable={false}
            side="left"
            fontSize={2.7}
            spacing={1.55}
            curve={1}
            tilt={6}
            blur={1.3}
            fade={0.55}
            minOpacity={0.16}
            inset={0}
            smoothing={9}
            textColor={theme === "dark" ? "#8f8b82" : "#9a978f"}
            activeColor={theme === "dark" ? "#f4f1e9" : "#14151a"}
            className={styles.wheelInner}
            onChange={(index) => setLanded(index === ITEMS.length - 1)}
          />
        </div>
      ) : null}
    </div>
  );
}
