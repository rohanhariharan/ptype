"use client";

import PixelPanel, { type Grid } from "./PixelPanel";

/** 7 × 8 droplet. One-pixel eyes punched out afterwards. */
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

/** 7 × 9 database: a hollow cylinder with two seams. */
const DB = [
  ".#####.",
  "#.....#",
  "#.....#",
  "#######",
  "#.....#",
  "#.....#",
  "#######",
  "#.....#",
  ".#####.",
];

/** Twelve stepped frames — the rock holds at each end. */
const ANGLES = [-8, -8, -6, -3, 0, 3, 6, 8, 8, 6, 3, 0];

function drawSeesaw({ set, rect, accent }: Grid, frame: number) {
  const angle = ANGLES[frame % ANGLES.length];
  const seat = (x: number) => 34 + Math.round((x - 24) * Math.tan((angle * Math.PI) / 180));

  // the pip is the only thing on the site in colour
  const pip = (x0: number, y0: number) => {
    PIP.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === "#") accent(x0 + x, y0 + y);
      }),
    );
    set(x0 + 2, y0 + 4, false);
    set(x0 + 4, y0 + 4, false);
  };

  const db = (x0: number, y0: number) => {
    DB.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === "#") set(x0 + x, y0 + y);
      }),
    );
  };

  // sun
  rect(40, 4, 3, 1);
  rect(39, 5, 5, 3);
  rect(40, 8, 3, 1);

  // one cloud
  rect(7, 11, 9, 1);
  rect(8, 10, 5, 1);

  // ground
  rect(2, 42, 44, 1);

  // fulcrum
  for (let y = 34; y <= 42; y++) {
    const w = Math.round((y - 34) * 0.3);
    rect(24 - w, y, w * 2 + 1, 1);
  }

  // plank
  for (let x = 6; x <= 42; x++) set(x, seat(x));

  // riders
  pip(11, seat(14) - 8);
  db(30, seat(33) - 9);

  // dust where the low end lands
  if (Math.abs(angle) >= 8) {
    const x = angle > 0 ? 3 : 43;
    rect(x, 40, 2, 2);
    set(angle > 0 ? x + 2 : x - 1, 41);
  }
}

export default function PipMatrix() {
  return <PixelPanel draw={drawSeesaw} stillFrame={4} />;
}
