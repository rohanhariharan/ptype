import PixelMatrix, { type Grid } from "./PixelMatrix";

/** Pip out for a walk: sun, clouds, a scrolling verge, and the character in
 *  the theme's accent. The same 96 x 48 matrix scene as the Typecode page. */

const W = 96;
const GROUND = 41;
const PX = 38;
const PY = 19;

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

function drawScene({ set, rect, accent, hole }: Grid, frame: number) {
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

  paint(SUN, 8, 5);
  rect(12, 1, 1, 2);
  rect(12, 16, 1, 2);
  rect(4, 9, 2, 1);
  rect(19, 9, 2, 1);
  const cloudBob = frame % 6 < 3 ? 0 : 1;
  paint(CLOUD, 30, 9 - cloudBob);
  paint(CLOUD, 66, 13 + cloudBob);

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

  const py = PY + bob;
  paint(BODY, PX, py, true);
  for (const [x, y, w, h] of LEGS[pose]) rect(PX + x, py + y, w, h);

  if (frame % 6 !== 5) {
    hole(PX + 5, py + 10);
    hole(PX + 6, py + 10);
    hole(PX + 5, py + 11);
    hole(PX + 6, py + 11);
    hole(PX + 12, py + 10);
    hole(PX + 13, py + 10);
    hole(PX + 12, py + 11);
    hole(PX + 13, py + 11);
  }
}

export default function WelcomeMatrix() {
  return <PixelMatrix draw={drawScene} stillFrame={4} cols={96} rows={48} className="onboarding-matrix" />;
}
