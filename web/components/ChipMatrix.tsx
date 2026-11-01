"use client";

import PixelPanel, { type Grid } from "./PixelPanel";

/**
 * A chip doing work: the die swells and settles while the pulse runs clockwise
 * round the pins. Computation on the machine in front of you, not in a room you
 * will never see.
 */

const PACKAGE = { x: 12, y: 12, w: 24, h: 24 };

/** Pin positions — mirrored about the package's centre, so the four sides match. */
const PINS = [17, 21, 26, 30];

/** Die size per frame: two breaths of six frames each. */
const DIE = [6, 8, 10, 12, 10, 8, 6, 8, 10, 12, 10, 8];

function drawChip({ set, rect }: Grid, frame: number) {
  const { x, y, w, h } = PACKAGE;
  const right = x + w - 1;
  const bottom = y + h - 1;

  // package: a two-cell frame with the corners stepped off
  rect(x, y, w, 2);
  rect(x, bottom - 1, w, 2);
  rect(x, y, 2, h);
  rect(right - 1, y, 2, h);
  for (const [cx, cy] of [
    [x, y],
    [right, y],
    [x, bottom],
    [right, bottom],
  ]) {
    set(cx, cy, false);
  }

  // pins, reaching one step further on whichever side the pulse has reached
  const side = Math.floor(frame / 3) % 4;
  for (const p of PINS) {
    const up = side === 0 ? 4 : 2;
    const down = side === 2 ? 4 : 2;
    const left = side === 3 ? 4 : 2;
    const out = side === 1 ? 4 : 2;
    rect(p, y - up, 1, up);
    rect(p, bottom + 1, 1, down);
    rect(x - left, p, left, 1);
    rect(right + 1, p, out, 1);
  }

  // the die, breathing around the same centre
  const d = DIE[frame % DIE.length];
  rect(24 - d / 2, 24 - d / 2, d, d);
}

export default function ChipMatrix() {
  return <PixelPanel draw={drawChip} stillFrame={3} small />;
}
