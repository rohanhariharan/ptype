"use client";

import PixelPanel, { type Grid } from "./PixelPanel";

/**
 * A filled page being printed: the sheet is solid and the type is punched out
 * of it a line at a time. When the last line is down, a tick is cut into the
 * bottom of the page.
 */

const PAGE = { x: 12, y: 9, w: 24, h: 30 };

/** Body lines: [row, width], punched out one per frame. */
const LINES: [number, number][] = [
  [18, 14],
  [22, 11],
  [26, 12],
];

/** A check mark, cut rather than drawn. */
const TICK = [
  [15, 31],
  [16, 32],
  [17, 33],
  [18, 34],
  [19, 33],
  [20, 32],
  [21, 31],
  [22, 30],
  [23, 29],
];

function drawPage({ set, rect }: Grid, frame: number) {
  const { x, y, w, h } = PAGE;
  const right = x + w - 1;
  const bottom = y + h - 1;

  // the sheet
  rect(x, y, w, h);

  // corners, stepped off
  for (const [cx, cy] of [
    [x, y],
    [right, y],
    [x, bottom],
    [right, bottom],
  ]) {
    set(cx, cy, false);
  }

  // heading
  rect(x + 4, y + 4, 14, 2, false);

  // body copy, a line at a time
  LINES.forEach(([row, width], i) => {
    if (frame >= i) rect(x + 3, row, width, 2, false);
  });

  // the tick lands once everything is down
  if (frame >= 7) {
    for (const [tx, ty] of TICK) set(tx, ty, false);
  }
}

export default function FileMatrix() {
  return <PixelPanel draw={drawPage} stillFrame={9} small />;
}
