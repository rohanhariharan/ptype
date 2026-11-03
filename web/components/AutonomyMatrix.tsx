"use client";

import PixelPanel, { type Grid } from "./PixelPanel";

/**
 * The autonomy loop, drawn as the prompt bar it happens in: a robot chip, a
 * prompt typing itself, the eighteen block policy bar filling, and the pip
 * below watching. Twenty four frames so one loop takes three seconds.
 */

const W = 96;
const H = 48;
const GROUND = 41;
const PX = 38;
const PY = 23;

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

/** The same nine by seven robot the app uses for its autonomy chip. */
const ROBOT = [
  "....#....",
  "..#####..",
  ".#.....#.",
  ".#.#.#.#.",
  ".#.....#.",
  ".#######.",
  "..#...#..",
];

const BUSH = ["..###..", ".#####.", "#######"];

const BAR_X = 10;
const BAR_Y = 3;
const BAR_W = 74;
const BAR_H = 11;

function drawScene({ set, rect, accent }: Grid, frame: number) {
  const paint = (mask: string[], x0: number, y0: number, colour = false) => {
    mask.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== "#") return;
        if (colour) accent(x0 + x, y0 + y);
        else set(x0 + x, y0 + y);
      }),
    );
  };

  // the prompt bar, corners cut by one cell
  for (let x = BAR_X + 1; x < BAR_X + BAR_W; x++) {
    set(x, BAR_Y);
    set(x, BAR_Y + BAR_H);
  }
  for (let y = BAR_Y + 1; y < BAR_Y + BAR_H; y++) {
    set(BAR_X, y);
    set(BAR_X + BAR_W, y);
  }

  // robot chip, and the prompt being written beside it
  paint(ROBOT, BAR_X + 4, BAR_Y + 2, true);
  const line1 = Math.min(18, Math.floor((frame * 20) / 24));
  const line2 = Math.min(10, Math.max(0, Math.floor(((frame - 10) * 20) / 24)));
  for (let i = 0; i < line1; i++) set(BAR_X + 16 + i * 2, BAR_Y + 4);
  for (let i = 0; i < line2; i++) set(BAR_X + 16 + i * 2, BAR_Y + 7);

  // caret
  if (frame % 4 < 2) {
    const cx = BAR_X + 16 + line1 * 2;
    if (cx < BAR_X + BAR_W - 6) rect(cx, BAR_Y + 4, 1, 2, true);
  }

  // send, lit once the prompt is complete
  const sx = BAR_X + 64;
  const sy = BAR_Y + 3;
  if (frame >= 21) {
    rect(sx, sy, 5, 5, true);
    rect(sx + 1, sy + 1, 3, 3, false);
    accent(sx, sy);
    accent(sx + 4, sy + 4);
  } else {
    rect(sx, sy, 5, 5, true);
    rect(sx + 1, sy + 1, 3, 3, false);
  }

  // eighteen blocks in three groups of six
  const bw = 3;
  const bh = 3;
  const gap = 1;
  const groupGap = 3;
  const per = 6;
  const groupW = per * bw + (per - 1) * gap;
  const total = groupW * 3 + groupGap * 2;
  const bx = Math.floor((W - total) / 2);
  const filled = Math.min(18, Math.floor(((frame + 1) * 18) / 24));
  let n = 0;

  for (let g = 0; g < 3; g++) {
    const gx = bx + g * (groupW + groupGap);
    for (let i = 0; i < per; i++) {
      const x = gx + i * (bw + gap);
      if (n < filled) {
        for (let j = 0; j < bh; j++) for (let k = 0; k < bw; k++) accent(x + k, 18 + j);
      } else {
        rect(x, 20, bw, 1, true);
      }
      n++;
    }
  }

  // ground
  rect(0, GROUND, W, 1);
  paint(BUSH, 6, GROUND - 3);
  paint(BUSH, 84, GROUND - 3);

  // the pip, looking up at the loop
  paint(BODY, PX, PY, true);

  const blink = frame === 7 || frame === 15 || frame === 23;
  if (blink) {
    rect(PX + 5, PY + 10, 2, 1, false);
    rect(PX + 12, PY + 10, 2, 1, false);
  } else {
    rect(PX + 5, PY + 9, 2, 2, false);
    rect(PX + 12, PY + 9, 2, 2, false);
  }
}

export default function AutonomyMatrix() {
  return (
    <PixelPanel
      draw={drawScene}
      stillFrame={9}
      cols={W}
      rows={H}
      frames={24}
      className="autonomy-panel"
    />
  );
}
