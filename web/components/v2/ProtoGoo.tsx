"use client";

import { useEffect, useRef } from "react";

/**
 * The proto Engine mark: five wireframe globes — latitude and longitude lines
 * across each sphere — that drift, swell and merge as metaballs, then settle
 * into the exact geometry of /brand/proto-agent.svg.
 *
 * The merge is metaball behaviour: a faint filled copy of the same circles runs
 * through the goo filter, so the bodies blend into one another while the lines
 * stay crisp on top.
 *
 * Motion runs once, on first sight, and is skipped under prefers-reduced-motion.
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

/** One globe at unit radius, so a scale transform is the whole animation. */
function Globe() {
  return (
    <g fill="none" stroke="#ffffff" strokeWidth="2">
      <circle r="1" vectorEffect="non-scaling-stroke" />
      <ellipse rx="1" ry="0.34" cy="-0.58" vectorEffect="non-scaling-stroke" />
      <ellipse rx="1" ry="0.34" vectorEffect="non-scaling-stroke" />
      <ellipse rx="1" ry="0.34" cy="0.58" vectorEffect="non-scaling-stroke" />
      <ellipse rx="0.34" ry="1" vectorEffect="non-scaling-stroke" />
      <ellipse rx="0.72" ry="1" vectorEffect="non-scaling-stroke" />
    </g>
  );
}

export default function ProtoGoo({ className }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const blurRef = useRef<SVGFEGaussianBlurElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const bodies = Array.from(svg.querySelectorAll<SVGCircleElement>("[data-body]"));
    const globes = Array.from(svg.querySelectorAll<SVGGElement>("[data-globe]"));
    if (!bodies.length || !globes.length) return;

    const place = (i: number, x: number, y: number, r: number) => {
      bodies.forEach((el) => {
        if (Number(el.dataset.i) !== i) return;
        el.setAttribute("cx", x.toFixed(2));
        el.setAttribute("cy", y.toFixed(2));
        el.setAttribute("r", r.toFixed(2));
      });
      globes[i].setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${r.toFixed(2)})`);
    };

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const setStatic = () => {
      BLOBS.forEach((b, i) => place(i, b.cx, b.cy, b.r));
      blurRef.current?.setAttribute("stdDeviation", "5");
    };

    if (reduced) {
      setStatic();
      return;
    }

    let raf = 0;
    let start = 0;
    let frozen: { x: number; y: number; r: number }[] | null = null;
    let observer: IntersectionObserver | null = null;

    const frame = (now: number) => {
      if (!start) start = now;
      const t = now - start;

      if (t < DRIFT_MS) {
        const s = t / 1000;
        BLOBS.forEach((b, i) => {
          const phase = i * 1.7 + 0.4;
          const speed = 0.34 + i * 0.055;
          const amp = 6 + i * 1.5;
          const x = b.cx + Math.sin(s * speed + phase) * amp * 1.15;
          const y = b.cy + Math.cos(s * speed * 0.82 + phase * 1.6) * amp;
          const r = b.r * (1 + 0.13 * Math.sin(s * speed * 0.7 + phase * 2.1));
          place(i, x, y, r);
        });
        // more surface tension while liquid, back to the asset's 5 as it sets
        blurRef.current?.setAttribute("stdDeviation", (11 + Math.sin(t / 900) * 1.1).toFixed(2));
      } else {
        if (!frozen) {
          frozen = BLOBS.map((_, i) => ({
            x: Number(bodies[i].getAttribute("cx")),
            y: Number(bodies[i].getAttribute("cy")),
            r: Number(bodies[i].getAttribute("r")),
          }));
        }
        const raw = Math.min(1, (t - DRIFT_MS) / SETTLE_MS);
        BLOBS.forEach((b, i) => {
          const p = Math.min(1, Math.max(0, (raw - i * 0.05) / (1 - 4 * 0.05)));
          const e = easeOut(p);
          const from = frozen![i];
          place(i, from.x + (b.cx - from.x) * e, from.y + (b.cy - from.y) * e, from.r + (b.r - from.r) * e);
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
        <filter id="proto-rim" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b" />
          <feColorMatrix in="b" type="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9" result="g" />
          <feMorphology in="g" operator="dilate" radius="1.1" result="d" />
          <feComposite in="d" in2="g" operator="out" />
        </filter>
      </defs>

      <rect width="258" height="258" rx="59" fill="#12120f" />

      {/* the metaball union: one mask gives the merged silhouette to the fill,
          the wireframes and the rim, so the spheres read as a single body */}
      <mask id="proto-union">
        <g fill="#ffffff" filter="url(#proto-goo)">
          {BLOBS.map((b, i) => (
            <circle key={i} data-body data-i={i} cx={b.cx} cy={b.cy} r={b.r} />
          ))}
        </g>
      </mask>

      <rect width="258" height="258" fill="#ffffff" opacity="0.18" mask="url(#proto-union)" />

      <g mask="url(#proto-union)">
        {BLOBS.map((b, i) => (
          <g key={i} data-globe transform={`translate(${b.cx} ${b.cy}) scale(${b.r})`}>
            <Globe />
          </g>
        ))}
      </g>

      <g fill="#ffffff" filter="url(#proto-rim)">
        {BLOBS.map((b, i) => (
          <circle key={i} data-body data-i={i} cx={b.cx} cy={b.cy} r={b.r} />
        ))}
      </g>
    </svg>
  );
}
