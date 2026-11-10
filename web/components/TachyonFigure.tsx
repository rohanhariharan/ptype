"use client";

import { useEffect, useState } from "react";
import { AGENT_LOGOS } from "./agentLogos";

const N = AGENT_LOGOS.length; // 6 agents
const CX = 120;
const CY = 120;
const R = 82;
const CH = 17; // chamber radius
const PIP_R = 18; // Typecode chamber
const LOGO = 19;
const STEP_MS = 2000;

const FLAME = [
  "M2750 4943 c-76 -184 -136 -310 -178 -375 -71 -107 -208 -274 -391 -472 -312 -340 -461 -601 -538 -941 -25 -110 -25 -338 0 -454 71 -327 275 -674 449 -762 195 -98 428 -150 693 -154 228 -4 424 24 585 82 156 57 339 255 459 498 105 212 145 377 145 595 0 225 -43 403 -149 627 -99 210 -195 339 -526 705 -153 170 -290 382 -405 628 -61 130 -67 143 -80 147 -6 2 -35 -54 -64 -124z m112 -1244 c23 -44 78 -126 120 -182 254 -335 271 -359 327 -479 71 -150 86 -222 85 -403 0 -110 -5 -167 -18 -214 -39 -144 -106 -251 -215 -344 -105 -90 -215 -129 -361 -129 -237 0 -419 108 -524 311 -119 230 -120 471 -6 732 47 107 119 214 287 426 114 143 208 278 234 336 7 15 16 27 20 27 4 0 27 -36 51 -81z",
  "M2565 2966 c-80 -35 -95 -84 -94 -298 1 -223 8 -274 42 -304 36 -31 105 -41 144 -20 55 28 63 62 63 280 0 235 -8 284 -56 326 -38 33 -54 36 -99 16z",
  "M2955 2949 c-68 -48 -70 -55 -73 -268 -5 -242 0 -275 43 -318 27 -27 40 -33 77 -33 59 0 89 18 113 65 18 36 20 59 19 250 -1 180 -3 215 -18 244 -42 79 -102 102 -161 60z",
];

const unit = (fx: number, fy: number, tx: number, ty: number) => {
  const dx = tx - fx;
  const dy = ty - fy;
  const d = Math.hypot(dx, dy) || 1;
  return { x: dx / d, y: dy / d };
};

/** A little arrowhead polygon at (x,y) pointing along (dx,dy). */
const head = (x: number, y: number, dx: number, dy: number, s = 6.5) => {
  const bx = x - dx * s;
  const by = y - dy * s;
  const px = -dy;
  const py = dx;
  return `${x},${y} ${bx + (s / 2) * px},${by + (s / 2) * py} ${bx - (s / 2) * px},${by - (s / 2) * py}`;
};

/** Tachyon: the working agent fires a ray into Typecode; the instant it lands, Typecode
 *  fans rays out to the others; then the next agent takes over (every 2s). */
export default function TachyonFigure() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setStep((s) => s + 1), STEP_MS);
    return () => window.clearInterval(t);
  }, []);

  const active = step % N;
  const at = (i: number) => {
    const a = ((i * (360 / N) - 90) * Math.PI) / 180;
    return { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a) };
  };
  const chambers = AGENT_LOGOS.map((logo, i) => ({ logo, i, ...at(i) }));
  const shooter = chambers[active];

  // the incoming ray: shooter edge → Typecode edge, arrowhead into Typecode
  const dIn = unit(shooter.x, shooter.y, CX, CY);
  const inFrom = { x: shooter.x + dIn.x * (CH + 1), y: shooter.y + dIn.y * (CH + 1) };
  const inTo = { x: CX - dIn.x * (PIP_R + 2), y: CY - dIn.y * (PIP_R + 2) };

  // the fanned-out rays: Typecode edge → each other agent's edge, arrowhead outward
  const out = chambers
    .filter((c) => c.i !== active)
    .map((c) => {
      const d = unit(CX, CY, c.x, c.y);
      return {
        i: c.i,
        from: { x: CX + d.x * (PIP_R + 2), y: CY + d.y * (PIP_R + 2) },
        to: { x: c.x - d.x * (CH + 2), y: c.y - d.y * (CH + 2) },
        d,
      };
    });

  return (
    <figure className="tachyon-fig" aria-label="Tachyon — an agent fires a request into Typecode, which fans it out to the others">
      <svg viewBox="0 0 240 240" role="img">
        <g className="tz-shot" key={step}>
          {out.map((o) => (
            <g key={o.i}>
              <line className="tz-ray out" pathLength={1} x1={o.from.x} y1={o.from.y} x2={o.to.x} y2={o.to.y} />
              <polygon className="tz-head out" points={head(o.to.x, o.to.y, o.d.x, o.d.y)} />
            </g>
          ))}
          <line className="tz-ray" pathLength={1} x1={inFrom.x} y1={inFrom.y} x2={inTo.x} y2={inTo.y} />
          <polygon className="tz-head" points={head(inTo.x, inTo.y, dIn.x, dIn.y)} />
        </g>

        {/* agents */}
        <g className="tz-chambers">
          {chambers.map((c) => (
            <g key={c.i} className={`tz-chamber${c.i === active ? " live" : ""}`}>
              <circle cx={c.x} cy={c.y} r={CH} />
              <svg x={c.x - LOGO / 2} y={c.y - LOGO / 2} width={LOGO} height={LOGO} viewBox={c.logo.viewBox ?? "0 0 24 24"}>
                {c.logo.paths.map((d, k) => (
                  <path key={k} d={d} />
                ))}
              </svg>
            </g>
          ))}
        </g>

        {/* Typecode, in a chamber like the rest */}
        <g className="tz-pip">
          <circle cx={CX} cy={CY} r={PIP_R} />
          <svg x={CX - 12} y={CY - 13} width={24} height={26} viewBox="0 0 600 630">
            <g transform="translate(0,630) scale(0.1,-0.1)" fill="currentColor">
              {FLAME.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
          </svg>
        </g>
      </svg>
    </figure>
  );
}
