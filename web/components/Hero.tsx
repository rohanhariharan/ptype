"use client";

import { useEffect, useRef, useState } from "react";

const SHOTS = [
  "/landscapes/1018.jpg",
  "/landscapes/1015.jpg",
  "/landscapes/1016.jpg",
  "/landscapes/1036.jpg",
  "/landscapes/1043.jpg",
];
const DOWNLOADS = "/docs#install";

/**
 * The hero scene: a full-bleed landscape that shuffles between shots, with the
 * console window floating in it. Scrolling zooms into the window, then the page
 * releases and the next section moves up.
 */
export default function Hero() {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);

  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // shuffle the landscape
  useEffect(() => {
    if (reduce) {
      document.documentElement.classList.add("no-scene-motion");
      return;
    }
    const t = window.setInterval(() => setActive((a) => (a + 1) % SHOTS.length), 5000);
    return () => window.clearInterval(t);
  }, [reduce]);

  // scroll progress → --p (0 at the top, 1 when the scene is fully scrolled)
  useEffect(() => {
    if (reduce) return;
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const total = el.offsetHeight - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -el.getBoundingClientRect().top / total)) : 0;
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
  }, [reduce]);

  return (
    <section className="scene" ref={ref}>
      <div className="scene-pin">
        <div className="scene-bg" aria-hidden="true">
          {SHOTS.map((src, i) => (
            <img key={src} src={src} alt="" className={i === active ? "on" : ""} />
          ))}
        </div>
        <div className="scene-veil" aria-hidden="true" />

        <div className="wrap scene-copy">
          <h1>The local-first AI that runs your projects, not just your chats.</h1>
          <div className="hero-cta">
            <a className="btn btn-primary" href={DOWNLOADS}>
              Download for macOS &amp; Windows
            </a>
            <a className="btn btn-ghost" href="#how">
              See how it works →
            </a>
          </div>
        </div>

        <div className="scene-window">
          <div className="shot">
            <div className="shot-bar">
              <i />
              <i />
              <i />
            </div>
            <div className="shot-body">
              <video
                src="/preview.mp4"
                poster="/preview.jpg"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
