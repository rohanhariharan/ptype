"use client";

import { useEffect, useRef } from "react";

/**
 * The proto Engine mark as a lava lamp: five blobs drift, swell and merge on a
 * goo filter for a few seconds, then ease back into the exact artwork of
 * /brand/proto-agent.svg.
 *
 * The target coordinates are the shipped asset, so the settled state is the
 * logo, not an approximation of it. Motion runs once, on first sight, and is
 * skipped entirely under prefers-reduced-motion.
 */
const BLOBS = [
  { cx: 113, cy: 59.7, r: 21.5 },
  { cx: 144, cy: 129, r: 43 },
  { cx: 180, cy: 94, r: 25 },
  { cx: 62.7, cy: 136, r: 22.5 },
  { cx: 133, cy: 211, r: 24.5 },
];

const DRIFT_MS = 5200;
const SETTLE_MS = 2600;

const easeOut = (p: number) => 1 - Math.pow(1 - p, 4);

export default function ProtoGoo({ className }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const blurRef = useRef<SVGFEGaussianBlurElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const circles = Array.from(svg.querySelectorAll<SVGCircleElement>("[data-blob]"));
    if (!circles.length) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const setStatic = () => {
      circles.forEach((el, i) => {
        el.setAttribute("cx", String(BLOBS[i].cx));
        el.setAttribute("cy", String(BLOBS[i].cy));
        el.setAttribute("r", String(BLOBS[i].r));
      });
      blurRef.current?.setAttribute("stdDeviation", "5");
    };

    if (reduced) {
      setStatic();
      return;
    }

    let raf = 0;
    let start = 0;
    let frozen: { cx: number; cy: number; r: number }[] | null = null;
    let observer: IntersectionObserver | null = null;

    const frame = (now: number) => {
      if (!start) start = now;
      const t = now - start;

      if (t < DRIFT_MS) {
        const s = t / 1000;
        circles.forEach((el, i) => {
          const b = BLOBS[i];
          const phase = i * 1.7 + 0.4;
          const speed = 0.34 + i * 0.055;
          const amp = 6 + i * 1.5;
          el.setAttribute("cx", (b.cx + Math.sin(s * speed + phase) * amp * 1.15).toFixed(2));
          el.setAttribute("cy", (b.cy + Math.cos(s * speed * 0.82 + phase * 1.6) * amp).toFixed(2));
          el.setAttribute("r", (b.r * (1 + 0.13 * Math.sin(s * speed * 0.7 + phase * 2.1))).toFixed(2));
        });
        // more surface tension while liquid, back to the asset's 5 as it sets
        blurRef.current?.setAttribute("stdDeviation", (11 + Math.sin(t / 900) * 1.1).toFixed(2));
      } else {
        if (!frozen) {
          frozen = circles.map((el) => ({
            cx: Number(el.getAttribute("cx")),
            cy: Number(el.getAttribute("cy")),
            r: Number(el.getAttribute("r")),
          }));
        }
        const raw = Math.min(1, (t - DRIFT_MS) / SETTLE_MS);
        circles.forEach((el, i) => {
          // a small stagger, outer blobs last, so it closes like a drop
          const p = Math.min(1, Math.max(0, (raw - i * 0.05) / (1 - 4 * 0.05)));
          const e = easeOut(p);
          const from = frozen![i];
          const b = BLOBS[i];
          el.setAttribute("cx", (from.cx + (b.cx - from.cx) * e).toFixed(2));
          el.setAttribute("cy", (from.cy + (b.cy - from.cy) * e).toFixed(2));
          el.setAttribute("r", (from.r + (b.r - from.r) * e).toFixed(2));
        });
        blurRef.current?.setAttribute("stdDeviation", (11 + (5 - 11) * easeOut(raw)).toFixed(2));

        if (raw >= 1) {
          setStatic();
          return;
        }
      }

      raf = requestAnimationFrame(frame);
    };

    observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer?.disconnect();
        observer = null;
        raf = requestAnimationFrame(frame);
      },
      { threshold: 0.6 },
    );
    observer.observe(svg);

    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      className={className}
      viewBox="0 0 258 258"
      role="img"
      aria-label="proto Engine"
    >
      <defs>
        <filter id="proto-goo" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feGaussianBlur ref={blurRef} in="SourceGraphic" stdDeviation="5" result="blur" />
          <feColorMatrix
            in="blur"
            type="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"
            result="goo"
          />
        </filter>
      </defs>
      <rect width="258" height="258" rx="59" fill="#12120f" />
      <g fill="#ffffff" filter="url(#proto-goo)">
        {BLOBS.map((b, i) => (
          <circle key={i} data-blob cx={b.cx} cy={b.cy} r={b.r} />
        ))}
      </g>
    </svg>
  );
}
