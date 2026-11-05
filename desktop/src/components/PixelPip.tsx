import { useEffect, useState, type CSSProperties } from "react";

/**
 * Pixel Pip — the mascot as a 14×16 sprite, perched on the prompt bar.
 *
 * One small finished set of states: idle (breathe + blink), thinking (looks
 * around, random props), working (fast bob + steam), done (hop + spark),
 * error (shake + bang) and offline (slow breath + zzz).
 *
 * The grid stays 1-bit; only the props break it, on purpose.
 */

export type PipState = "idle" | "thinking" | "working" | "done" | "error" | "offline";
export type PipAction = "web" | "read" | "write" | "delete";

// The Typecode page pip: 19 x 18, body only.
const BODY = [
  "........###........",
  ".......#####.......",
  "......#######......",
  ".....#########.....",
  "....###########....",
  "...#############...",
  "..###############..",
  "..###############..",
  ".#################.",
  ".#################.",
  ".#################.",
  ".#################.",
  ".#################.",
  ".#################.",
  "..###############..",
  "..###############..",
  "...#############...",
  "....###########....",
];

type Eye = { x: number; y: number; w: number; h: number };

const EYES: Record<string, Eye[]> = {
  open: [
    { x: 5, y: 10, w: 2, h: 2 },
    { x: 12, y: 10, w: 2, h: 2 },
  ],
  blink: [
    { x: 5, y: 11, w: 2, h: 1 },
    { x: 12, y: 11, w: 2, h: 1 },
  ],
  left: [
    { x: 4, y: 10, w: 2, h: 2 },
    { x: 11, y: 10, w: 2, h: 2 },
  ],
  right: [
    { x: 6, y: 10, w: 2, h: 2 },
    { x: 13, y: 10, w: 2, h: 2 },
  ],
  squint: [
    { x: 5, y: 11, w: 2, h: 1 },
    { x: 12, y: 11, w: 2, h: 1 },
  ],
  closed: [
    { x: 5, y: 11, w: 2, h: 1 },
    { x: 12, y: 11, w: 2, h: 1 },
  ],
};

/** One burst, twelve bits. Deterministic so it reads the same twice. */
const CONFETTI = Array.from({ length: 18 }, (_, i) => {
  const side = i % 2 === 0 ? -1 : 1;
  return {
    // fractions of the sprite, so the burst scales with it
    fx: side * (0.3 + (i % 6) * 0.12),
    fy: 0.24 + (i % 5) * 0.09,
    rot: side * (140 + i * 30),
    delay: (i % 5) * 0.03,
    color: 2 + (i % 4),
  };
});

export default function PixelPip({
  state,
  size = 28,
  celebrate = true,
  color,
  action = null,
}: {
  state: PipState;
  size?: number;
  celebrate?: boolean;
  color?: string;
  action?: PipAction | null;
}) {
  const [blink, setBlink] = useState(false);
  const [look, setLook] = useState<"open" | "left" | "right">("open");

  // Idle blinks, at an irregular cadence.
  useEffect(() => {
    if (state !== "idle" && state !== "done") {
      setBlink(false);
      return;
    }
    let alive = true;
    let id = 0;
    const tick = () => {
      if (!alive) return;
      setBlink(true);
      window.setTimeout(() => alive && setBlink(false), 120);
      id = window.setTimeout(tick, 2400 + Math.random() * 3600);
    };
    id = window.setTimeout(tick, 1200 + Math.random() * 1800);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [state]);

  // Thinking and working: eyes wander.
  useEffect(() => {
    if (state !== "thinking" && state !== "working") {
      setLook("open");
      return;
    }
    setLook("open");
    const id = window.setInterval(() => {
      const pick = Math.random();
      setLook(pick < 0.5 ? "open" : pick < 0.75 ? "left" : "right");
    }, 850);
    return () => window.clearInterval(id);
  }, [state]);

  const eyes =
    state === "offline"
      ? EYES.closed
      : state === "error"
        ? EYES.squint
        : state === "done"
          ? EYES.squint
          : blink
            ? EYES.blink
            : EYES[look];

  const acting = state === "working" && action;
  const prop = acting
    ? null
    : state === "working"
      ? "steam"
      : state === "offline"
        ? "zzz"
        : state === "error"
          ? "bang"
          : null;

  return (
    <div
      className={`pixel-pip pip-${state}`}
      style={{ width: size, height: Math.round(size * (18 / 19)), color }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 19 18" width="100%" height="100%" shapeRendering="crispEdges" focusable="false">
        {BODY.map((row, y) =>
          state === "working" && !acting && y < 3
            ? null
            : [...row].map((ch, x) =>
                ch === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null,
              ),
        )}
        {eyes.map((e, i) => (
          <rect key={`e${i}`} className="pip-eye" x={e.x} y={e.y} width={e.w} height={e.h} />
        ))}
        {state === "working" && !acting ? (
          <g className="pip-hat">
            <rect x="6" y="0" width="7" height="1" />
            <rect x="5" y="1" width="9" height="1" />
            <rect x="3" y="2" width="13" height="1" />
          </g>
        ) : null}
      </svg>

      {state === "thinking" ? (
        <svg
          className="pp-bulb"
          viewBox="0 0 5 7"
          width={Math.max(10, Math.round(size * 0.38))}
          height={Math.max(14, Math.round(size * 0.54))}
          style={{ top: -Math.round(size * 0.62) }}
          shapeRendering="crispEdges"
          aria-hidden="true"
        >
          <rect x="2" y="0" width="1" height="1" fill="#ffe2a0" />
          <rect x="1" y="1" width="3" height="1" fill="#ffe2a0" />
          <rect x="0" y="2" width="5" height="2" fill="#ffe2a0" />
          <rect x="1" y="4" width="3" height="1" fill="#ffe2a0" />
          <rect x="1" y="5" width="3" height="1" fill="#d9d6cf" />
          <rect x="2" y="6" width="1" height="1" fill="#d9d6cf" />
          <rect x="2" y="3" width="1" height="1" fill="#fff8e8" />
        </svg>
      ) : null}

      {state === "working" && !acting ? (
        <svg
          className="pp-hammer"
          viewBox="0 0 8 12"
          width={Math.min(20, Math.max(12, Math.round(size * 0.45)))}
          height={Math.min(26, Math.max(16, Math.round(size * 0.62)))}
          shapeRendering="crispEdges"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="2" height="8" fill="#c08a4a" />
          <rect x="1" y="1" width="6" height="3" fill="#d9d6cf" />
          <rect x="2" y="0" width="4" height="1" fill="#d9d6cf" />
        </svg>
      ) : null}

      {state === "done" && celebrate ? (
        <span className="pp-confetti" aria-hidden="true">
          {CONFETTI.map((c, i) => (
            <i
              key={i}
              style={
                {
                  "--dx": `${(c.fx * size).toFixed(1)}px`,
                  "--dy": `${(c.fy * size).toFixed(1)}px`,
                  "--up": `${(-size * 0.28).toFixed(1)}px`,
                  "--rot": `${c.rot}deg`,
                  animationDelay: `${c.delay}s`,
                  width: Math.max(3, Math.round(size * 0.06)),
                  height: Math.max(3, Math.round(size * 0.06)),
                  background: `var(--r${c.color})`,
                } as CSSProperties
              }
            />
          ))}
        </span>
      ) : null}

      {prop === "steam" ? (
        <>
          <i className="pp-bit pp-steam a" />
          <i className="pp-bit pp-steam b" />
          <i className="pp-bit pp-steam c" />
        </>
      ) : null}
      {prop === "zzz" ? (
        <>
          <i className="pp-bit pp-z a">z</i>
          <i className="pp-bit pp-z b">z</i>
        </>
      ) : null}
      {prop === "bang" ? <i className="pp-bit pp-bang">!</i> : null}

      {acting && action === "web" ? (
        <svg className="pp-action pp-globe" viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
          <g fill="currentColor">
            <rect x="4" y="0" width="6" height="2" />
            <rect x="2" y="2" width="2" height="2" />
            <rect x="10" y="2" width="2" height="2" />
            <rect x="0" y="4" width="2" height="6" />
            <rect x="12" y="4" width="2" height="6" />
            <rect x="2" y="10" width="2" height="2" />
            <rect x="10" y="10" width="2" height="2" />
            <rect x="4" y="12" width="6" height="2" />
          </g>
          <g className="spin-a" fill="currentColor">
            <rect x="4" y="2" width="2" height="10" />
            <rect x="6" y="4" width="2" height="2" />
            <rect x="6" y="6" width="2" height="2" />
          </g>
          <g className="spin-b" fill="currentColor">
            <rect x="8" y="2" width="2" height="10" />
            <rect x="4" y="6" width="2" height="2" />
            <rect x="4" y="8" width="2" height="2" />
          </g>
        </svg>
      ) : null}

      {acting && action === "write" ? (
        <svg className="pp-action pp-pencil" viewBox="0 0 4 16" shapeRendering="crispEdges" aria-hidden="true">
          <rect className="wood" x="0" y="0" width="4" height="10" />
          <rect className="band" x="0" y="9" width="4" height="2" />
          <rect className="wood" x="0" y="11" width="4" height="3" />
          <rect className="lead" x="1" y="14" width="2" height="2" />
        </svg>
      ) : null}

      {acting && action === "read" ? (
        <>
          <svg className="pp-action pp-specs" viewBox="0 0 15 6" shapeRendering="crispEdges" aria-hidden="true">
            <g fill="currentColor">
              <rect x="0" y="0" width="5" height="1" />
              <rect x="0" y="5" width="5" height="1" />
              <rect x="0" y="0" width="1" height="6" />
              <rect x="4" y="0" width="1" height="6" />
              <rect x="10" y="0" width="5" height="1" />
              <rect x="10" y="5" width="5" height="1" />
              <rect x="10" y="0" width="1" height="6" />
              <rect x="14" y="0" width="1" height="6" />
              <rect x="5" y="1" width="5" height="1" />
            </g>
          </svg>
          <svg className="pp-action pp-book" viewBox="0 0 14 8" shapeRendering="crispEdges" aria-hidden="true">
            <rect className="page" x="0" y="0" width="14" height="8" />
            <g fill="currentColor">
              <rect x="0" y="0" width="14" height="1" />
              <rect x="0" y="7" width="14" height="1" />
              <rect x="0" y="0" width="1" height="8" />
              <rect x="13" y="0" width="1" height="8" />
              <rect x="6" y="0" width="1" height="8" />
              <rect x="2" y="2" width="3" height="1" opacity=".5" />
              <rect x="2" y="4" width="3" height="1" opacity=".5" />
              <rect x="9" y="2" width="3" height="1" opacity=".5" />
              <rect x="9" y="4" width="3" height="1" opacity=".5" />
            </g>
            <rect className="turn" x="7" y="1" width="3" height="6" />
          </svg>
        </>
      ) : null}

      {acting && action === "delete" ? (
        <>
          <svg className="pp-action pp-trash" viewBox="0 0 12 14" shapeRendering="crispEdges" aria-hidden="true">
            <g className="lid" fill="currentColor">
              <rect x="4" y="0" width="4" height="2" />
              <rect x="0" y="2" width="12" height="2" />
            </g>
            <g fill="currentColor">
              <rect x="1" y="5" width="2" height="9" />
              <rect x="9" y="5" width="2" height="9" />
              <rect x="1" y="12" width="10" height="2" />
              <rect x="4" y="6" width="1" height="5" />
              <rect x="7" y="6" width="1" height="5" />
            </g>
          </svg>
          <svg className="pp-action pp-scrap" viewBox="0 0 4 4" shapeRendering="crispEdges" aria-hidden="true">
            <rect x="0" y="0" width="4" height="4" fill="currentColor" />
            <rect x="1" y="1" width="2" height="2" className="hole" />
          </svg>
        </>
      ) : null}
    </div>
  );
}
