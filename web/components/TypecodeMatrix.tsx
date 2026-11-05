"use client";

import PixelPanel, { type Grid } from "./PixelPanel";

/**
 * A pip out for a walk: sun, clouds, a verge that scrolls past, and the
 * character in ember. 96 x 48 cells, so at page width each dot stays around 7px
 * with a 4px gap and every pixel of it is visible.
 */

const W = 96;
const GROUND = 41;
const PX = 38;
const PY = 19;

/** Body of the pip, 19 wide by 18 tall. Eyes are punched out afterwards. */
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

/** Legs as [x, y, w, h] from the sprite origin. Three poses make the walk. */
const LEGS: [number, number, number, number][][] = [
  [
    [5, 18, 3, 4],
    [11, 18, 3, 4],
  ],
  [
    [3, 18, 3, 4],
    [13, 18, 3, 3],
  ],
  [
    [4, 18, 3, 3],
    [12, 18, 3, 4],
  ],
];

const GAIT = [0, 1, 0, 2];

const CLOUD = ["..####...", ".######..", "########."];

const SUN = [
  "..#####..",
  ".#######.",
  "#########",
  "#########",
  "#########",
  "#########",
  "#########",
  ".#######.",
  "..#####..",
];

const BUSH = ["..###..", ".#####.", "#######"];

function drawScene({ set, rect, accent }: Grid, frame: number) {
  const pose = GAIT[frame % GAIT.length];
  const bob = pose === 0 ? 0 : -1;

  const paint = (mask: string[], x0: number, y0: number, coloured = false) => {
    mask.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== "#") return;
        if (coloured) accent(x0 + x, y0 + y);
        else set(x0 + x, y0 + y);
      }),
    );
  };

  // sky
  paint(SUN, 8, 5);
  rect(12, 1, 1, 2);
  rect(12, 16, 1, 2);
  rect(4, 9, 2, 1);
  rect(19, 9, 2, 1);
  const cloudBob = frame % 6 < 3 ? 0 : 1;
  paint(CLOUD, 30, 9 - cloudBob);
  paint(CLOUD, 66, 13 + cloudBob);

  // verge, scrolling two cells a frame so twelve frames land on the spacing
  rect(0, GROUND, W, 1);
  const drift = frame * 2;
  for (let i = 0; i < 8; i++) {
    const x = (((i * 12 - drift) % W) + W) % W;
    set(x, 40);
    set(x + 1, 39);
    set(x + 2, 40);
  }

  paint(BUSH, 10, 38);
  paint(BUSH, 80, 38);

  // the pip, in colour
  const py = PY + bob;
  paint(BODY, PX, py, true);
  for (const [x, y, w, h] of LEGS[pose]) rect(PX + x, py + y, w, h);

  // eyes, and a blink every sixth frame
  if (frame % 6 !== 5) {
    rect(PX + 5, py + 10, 2, 2, false);
    rect(PX + 12, py + 10, 2, 2, false);
  }
}

export default function TypecodeMatrix() {
  return <PixelPanel draw={drawScene} stillFrame={4} cols={96} rows={48} className="typecode-panel" />;
}
