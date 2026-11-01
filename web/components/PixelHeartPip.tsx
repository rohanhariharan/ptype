import styles from "./PixelHeartPip.module.css";

/**
 * A pixel pip presenting a small heart: a 14 × 16 sprite and a 7 × 6 heart,
 * drawn on one grid so every cell stays crisp. The heart pops in, lifts twice
 * and fades out; the pip blinks. One colour, the ember accent, with the eyes
 * knocked out in paper.
 */

const PIP = [
  "......##......",
  ".....####.....",
  "....######....",
  "...########...",
  "...########...",
  "..##########..",
  "..##########..",
  ".############.",
  ".############.",
  ".############.",
  ".############.",
  ".############.",
  ".############.",
  "..##########..",
  "...########...",
  "....######....",
];

const HEART = [
  ".##.##",
  "######",
  "######",
  ".####.",
  "..##..",
];

const EYES: [number, number, number, number][] = [
  [4, 8, 2, 4],
  [8, 8, 2, 4],
];

const PX = 1;
const PY = 3;
const HX = 12;

function cells(map: string[], ox: number, oy: number): [number, number][] {
  const out: [number, number][] = [];
  map.forEach((row, y) => {
    [...row].forEach((cell, x) => {
      if (cell === "#") out.push([ox + x, oy + y]);
    });
  });
  return out;
}

const PIP_CELLS = cells(PIP, PX, PY);
const HEART_LOW = cells(HEART, HX, 1);
const HEART_HIGH = cells(HEART, HX, 0);

export default function PixelHeartPip({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="-2 0 19 20"
      shapeRendering="crispEdges"
      role="img"
      aria-label="Pip holding up a small heart"
    >
      <g className={styles.pip}>
        {PIP_CELLS.map(([x, y]) => (
          <rect key={`b${x}-${y}`} x={x} y={y} width={1} height={1} />
        ))}
      </g>

      <g className={styles.eyes}>
        {EYES.map(([x, y, w, h]) => (
          <rect key={`e${x}-${y}`} x={PX + x} y={PY + y} width={w} height={h} />
        ))}
      </g>

      <g className={styles.heartLow}>
        {HEART_LOW.map(([x, y]) => (
          <rect key={`hl${x}-${y}`} x={x} y={y} width={1} height={1} />
        ))}
      </g>

      <g className={styles.heartHigh}>
        {HEART_HIGH.map(([x, y]) => (
          <rect key={`hh${x}-${y}`} x={x} y={y} width={1} height={1} />
        ))}
      </g>
    </svg>
  );
}
