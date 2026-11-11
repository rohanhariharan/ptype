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

/** The Typecode mark: the 3 × 3 matrix with the T in five blues. */
const MARK_BLUE: Array<[number, number, string]> = [
  [64, 64, "#2b4976"],
  [199, 64, "#33568c"],
  [334, 64, "#42679f"],
  [199, 199, "#5279b4"],
  [199, 334, "#6a93d2"],
];
const MARK_DARK: Array<[number, number]> = [
  [64, 199],
  [334, 199],
  [64, 334],
  [334, 334],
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
          <g transform={`translate(${CX - 15} ${CY - 15}) scale(${30 / 512})`}>
            <rect width="512" height="512" rx="112" fill="#15161a" />
            {MARK_DARK.map(([x, y]) => (
              <rect key={`d-${x}-${y}`} x={x} y={y} width="115" height="115" rx="24" fill="#202227" />
            ))}
            {MARK_BLUE.map(([x, y, fill]) => (
              <rect key={`b-${x}-${y}`} x={x} y={y} width="115" height="115" rx="24" fill={fill} />
            ))}
          </g>
        </g>
      </svg>
    </figure>
  );
}
