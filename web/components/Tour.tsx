"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const IMG_W = 1920;
const IMG_H = 1050;

/** Points on the Overview screen (normalised), with a zoom and a label. */
const NOTES = [
  {
    name: "Sidebar",
    u: 0.075,
    v: 0.3,
    z: 1.7,
    title: "Everything, in one place",
    desc: "Projects, requests, agents, models and plugins — the whole workspace down the left.",
  },
  {
    name: "Projects",
    u: 0.21,
    v: 0.115,
    z: 3.0,
    title: "Projects you're running",
    desc: "Every project you've filed, and its task count.",
  },
  {
    name: "Progress",
    u: 0.5,
    v: 0.115,
    z: 3.2,
    title: "Live progress",
    desc: "Tasks complete across all of your projects, at a glance.",
  },
  {
    name: "Timeline",
    u: 0.79,
    v: 0.115,
    z: 3.2,
    title: "Every change, one axis",
    desc: "Seeds, agent runs, writes and commits — one timeline.",
  },
  {
    name: "Projects & progress",
    u: 0.6,
    v: 0.3,
    z: 2.1,
    title: "Projects & progress",
    desc: "Each project, with how far along it is.",
  },
];

/** The figure layer: the whole Overview with every leader line, shown first. */
const FIGURE_LINES: Array<[number, number, number, number]> = [
  [405, 126, 405, 190],
  [618, 126, 618, 190],
  [837, 126, 837, 190],
  [232, 271, 300, 271],
  [1000, 271, 968, 271],
];
const FIGURE_DOTS: Array<[number, number]> = [
  [405, 190],
  [618, 190],
  [837, 190],
  [300, 271],
  [968, 271],
];

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

// Where the establishing shot ends and the zoom sequence begins.
const INTRO = 0.16;
const FADE = 0.07;

/**
 * Take the tour: first the whole Overview with every leader line, then the camera
 * glides into each annotated part in turn (scroll or the ← → keys).
 */
export default function Tour() {
  const section = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const figure = useRef<SVGSVGElement>(null);
  const notesLayer = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const inView = useRef(false);
  const [dims, setDims] = useState({ w: 1440, h: 900 });

  const n = NOTES.length;

  useEffect(() => {
    const measure = () => {
      const el = pin.current;
      if (el) setDims({ w: el.clientWidth, h: el.clientHeight });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const { w, h } = dims;

  const geom = useMemo(() => {
    const ia = IMG_W / IMG_H;
    let imgW: number, imgH: number;
    if (w / h > ia) {
      imgW = w;
      imgH = w / ia;
    } else {
      imgH = h;
      imgW = h * ia;
    }
    const narrow = w < 820;
    const hx = narrow ? w * 0.5 : w * 0.42;
    const hy = narrow ? h * 0.4 : h * 0.5;
    const R = narrow ? Math.min(w, h) * 0.24 : Math.max(120, Math.min(190, Math.min(w, h) * 0.17));
    const lx = narrow ? w * 0.08 : hx + R + 74;
    const ly = narrow ? h * 0.72 : hy;
    return {
      imgW,
      imgH,
      ox: (w - imgW) / 2,
      oy: (h - imgH) / 2,
      hx,
      hy,
      R,
      lx,
      ly,
      hole: `radial-gradient(circle at ${hx}px ${hy}px, transparent ${R * 0.92}px, #000 ${R * 1.5}px)`,
    };
  }, [w, h]);

  const go = useCallback(
    (i: number) => {
      const target = Math.max(0, Math.min(n - 1, i));
      const el = section.current;
      if (!el) return;
      const total = el.offsetHeight - window.innerHeight;
      // note i sits after the intro
      const p = INTRO + ((target + 0.5) / n) * (1 - INTRO);
      window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + p * total, behavior: "smooth" });
    },
    [n],
  );

  // continuous, scroll-driven camera + intro crossfade
  useEffect(() => {
    const el = section.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const total = el.offsetHeight - window.innerHeight;
      const p = total > 0 ? clamp(-el.getBoundingClientRect().top / total) : 0;

      // crossfade: establishing shot → zoom sequence
      const allOp = clamp(1 - (p - INTRO) / FADE);
      if (figure.current) figure.current.style.opacity = allOp.toFixed(3);
      if (notesLayer.current) notesLayer.current.style.opacity = (1 - allOp).toFixed(3);

      // camera (notes)
      const t = clamp((p - INTRO) / (1 - INTRO)) * (n - 1);
      const i0 = Math.min(n - 1, Math.floor(t));
      const i1 = Math.min(n - 1, i0 + 1);
      const f = clamp(t - i0);
      const e = f * f * (3 - 2 * f);
      const a = NOTES[i0];
      const b = NOTES[i1];
      const u = a.u + (b.u - a.u) * e;
      const v = a.v + (b.v - a.v) * e;
      const z = a.z + (b.z - a.z) * e;
      const sx = geom.ox + u * geom.imgW;
      const sy = geom.oy + v * geom.imgH;
      const panX = geom.hx - (w / 2 + (sx - w / 2) * z);
      const panY = geom.hy - (h / 2 + (sy - h / 2) * z);
      cv.style.transform = `translate(${panX}px, ${panY}px) scale(${z})`;

      const near = Math.round(t);
      if (near !== activeRef.current) {
        activeRef.current = near;
        setActive(near);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [geom, n, w, h]);

  // arrow keys
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => (inView.current = e.isIntersecting), {
      threshold: 0.3,
    });
    io.observe(el);
    const onKey = (e: KeyboardEvent) => {
      if (!inView.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        go(activeRef.current + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(activeRef.current - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      io.disconnect();
      window.removeEventListener("keydown", onKey);
    };
  }, [go]);

  const note = NOTES[active];
  const [demoOpen, setDemoOpen] = useState(false);

  useEffect(() => {
    if (!demoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDemoOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [demoOpen]);

  return (
    <section className="tour" id="tour" ref={section}>
      <div className="tour-pin" ref={pin}>
        {/* establishing shot: the whole Overview, every leader line */}
        <svg
          className="tour-figure"
          ref={figure}
          viewBox="0 0 1240 640"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          <defs>
            <clipPath id="tour-clip">
              <rect x="250" y="150" width="740" height="405" rx="12" />
            </clipPath>
            <filter id="tour-shadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="18" stdDeviation="22" floodColor="#000" floodOpacity="0.18" />
            </filter>
          </defs>
          <g filter="url(#tour-shadow)">
            <image
              href="/overview.png"
              x="250"
              y="150"
              width="740"
              height="405"
              preserveAspectRatio="xMidYMid slice"
              clipPath="url(#tour-clip)"
            />
          </g>
          <rect x="250" y="150" width="740" height="405" rx="12" fill="none" stroke="#000" strokeOpacity="0.12" />
          <g className="tour-fl">
            {FIGURE_LINES.map(([x1, y1, x2, y2], i) => (
              <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
            ))}
          </g>
          <g className="tour-fd">
            {FIGURE_DOTS.map(([cx, cy], i) => (
              <circle key={i} cx={cx} cy={cy} r="3.5" />
            ))}
          </g>
          <text className="lab" x="405" y="112" textAnchor="middle">Projects you're running</text>
          <text className="lab" x="618" y="112" textAnchor="middle">Live progress across tasks</text>
          <text className="lab" x="837" y="112" textAnchor="middle">Every change, one axis</text>
          <text className="lab" x="60" y="246">The sidebar</text>
          <text className="desc" x="60" y="265">Projects, requests, agents,</text>
          <text className="desc" x="60" y="282">models — one place.</text>
          <text className="lab" x="1005" y="266">Projects &amp; progress</text>
          <text className="desc" x="1005" y="285">Each project, and how far along.</text>
        </svg>

        {/* the zoom sequence */}
        <div className="tour-notes" ref={notesLayer} style={{ opacity: 0 }}>
          <div className="tour-canvas" ref={canvas}>
            <img
              src="/overview.png"
              alt="The ptype Overview screen"
              style={{ left: geom.ox, top: geom.oy, width: geom.imgW, height: geom.imgH }}
            />
          </div>

          <div className="tour-spot" style={{ WebkitMaskImage: geom.hole, maskImage: geom.hole }} />

          <svg className="tour-lines" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
            <line x1={geom.hx} y1={geom.hy} x2={geom.lx} y2={geom.ly} />
            <circle cx={geom.hx} cy={geom.hy} r={4} />
          </svg>

          <div className="tour-label" style={{ left: geom.lx, top: geom.ly }} key={active}>
            <span className="tour-k">{note.name}</span>
            <h3>{note.title}</h3>
            <p>{note.desc}</p>
            <span className="tour-hint">scroll or use ← →</span>
          </div>
        </div>

        <div className="tour-copy">
          <h2>
            Take the tour — move around <em>the console.</em>
          </h2>
          <p className="tour-count">
            <span className="tour-k">{note.name}</span> · {active + 1} / {n}
          </p>
        </div>
      </div>

      <button className="tour-demo-btn" onClick={() => setDemoOpen(true)}>
        <span className="tour-demo-play" aria-hidden="true">▶</span>
        Watch the full demo
      </button>

      {demoOpen ? (
        <div className="demo-modal" role="dialog" aria-modal="true" aria-label="Typecode demo" onClick={() => setDemoOpen(false)}>
          <div className="demo-modal-inner" onClick={(e) => e.stopPropagation()}>
            <button className="demo-close" onClick={() => setDemoOpen(false)} aria-label="Close demo">
              ✕
            </button>
            <video src="/demo.mp4" controls autoPlay playsInline preload="metadata" />
          </div>
        </div>
      ) : null}
    </section>
  );
}
