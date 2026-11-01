"use client";

import PixelPanel, { type Grid } from "./PixelPanel";

/**
 * Tachyon: three workers on one mesh, with work moving between them.
 *
 * The wire runs node to node and closes, so a packet never jumps. The path is
 * trimmed to a length that divides evenly across the twelve frames, which keeps
 * the whole loop seamless at eight frames a second.
 */

const W = 96;
const H = 48;

/** The three workers, by centre. */
const NODES: [number, number][] = [
  [18, 14],
  [78, 14],
  [48, 38],
];

/** A worker, 7 wide by 8 tall. Eyes are punched out afterwards. */
const PIP = [
  "...#...",
  "..###..",
  ".#####.",
  "#######",
  "#######",
  "#######",
  ".#####.",
  "..###..",
];

/** Cells along a straight line, endpoints included. */
function line([x0, y0]: [number, number], [x1, y1]: [number, number]) {
  const cells: [number, number][] = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;

  for (;;) {
    cells.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return cells;
}

/** Node to node, then back to the first. */
const PATH: [number, number][] = [
  ...line(NODES[0], NODES[1]),
  ...line(NODES[1], NODES[2]),
  ...line(NODES[2], NODES[0]),
];

/** Trim to a multiple of twelve so the loop has no seam. */
let tail = 0;
while (PATH.length % 12 !== 0) PATH.push(PATH[tail++]);

const STEP = PATH.length / 12;
const PACKETS = 8;

function drawMesh({ set, rect, accent }: Grid, frame: number) {
  // the wire
  for (const [x, y] of PATH) set(x, y);

  // work in flight, spaced around the loop
  for (let i = 0; i < PACKETS; i++) {
    const at = (frame * STEP + Math.round((i * PATH.length) / PACKETS)) % PATH.length;
    const [x, y] = PATH[at];
    rect(x, y, 3, 3);
  }

  // the workers, sat on the wire
  for (const [cx, cy] of NODES) {
    const x0 = cx - 3;
    const y0 = cy - 4;

    PIP.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === "#") accent(x0 + x, y0 + y);
      }),
    );

    set(x0 + 2, y0 + 4, false);
    set(x0 + 4, y0 + 4, false);
  }
}

export default function TachyonMatrix() {
  return <PixelPanel draw={drawMesh} stillFrame={4} cols={W} rows={H} className="tachyon-panel" />;
}
