"use client";

import PixelPanel, { type Grid } from "./PixelPanel";

/**
 * A terminal: a request is typed in and the work comes back as bars of output
 * underneath it. Two cells thick throughout — at this scale a one-cell line
 * reads as dust, not as type.
 */

const WIN = { x: 6, y: 8, w: 36, h: 30 };

/** One cell per character, zeroes are the gaps between words. */
const COMMAND = [1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1];

/** Output: [row, width, frame it appears]. */
const OUTPUT: [number, number, number][] = [
  [24, 20, 6],
  [28, 14, 8],
  [32, 9, 10],
];

/** A two-cell chevron, pointing right. */
const PROMPT = [
  [10, 17],
  [11, 17],
  [11, 18],
  [12, 18],
  [12, 19],
  [13, 19],
  [12, 20],
  [11, 20],
  [11, 21],
  [10, 21],
];

function drawTerminal({ set, rect }: Grid, frame: number) {
  const { x, y, w, h } = WIN;
  const right = x + w - 1;
  const bottom = y + h - 1;

  // window, two cells thick
  rect(x, y, w, 2);
  rect(x, bottom - 1, w, 2);
  rect(x, y, 2, h);
  rect(right - 1, y, 2, h);

  // title bar
  rect(x + 2, y + 6, w - 4, 1);
  for (const dot of [10, 13, 16]) rect(dot, y + 2, 2, 2);

  for (const [px, py] of PROMPT) set(px, py);

  // the request, typed a few characters at a time
  const typed = Math.min(COMMAND.length, frame * 3);
  for (let i = 0; i < typed; i++) {
    if (COMMAND[i]) rect(16 + i, 18, 1, 2);
  }

  // cursor, blinking at the end of whatever has been typed so far
  if (frame % 4 !== 3) rect(16 + typed, 17, 2, 4);

  // what came back
  for (const [row, width, from] of OUTPUT) {
    if (frame >= from) rect(10, row, width, 2);
  }
}

export default function TerminalMatrix() {
  return <PixelPanel draw={drawTerminal} stillFrame={11} small />;
}
