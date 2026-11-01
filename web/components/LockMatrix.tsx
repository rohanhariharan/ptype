"use client";

import PixelPanel, { type Grid } from "./PixelPanel";

/**
 * A padlock. The shackle starts swung fully open — a quarter turn, so it lies
 * out to the right of the body — then swings back over the top and clicks down
 * into place. Twelve frames, eight a second.
 *
 * The shackle is described in its own frame (two legs plus a half-annulus arch)
 * and sampled per cell, so it stays solid at every angle instead of thinning
 * into a dotted staircase as it turns.
 */

/** The pivot: the base of the retained leg, on the body's top edge. */
const HINGE = { x: 28, y: 24 };

/** Body box, 16 cells wide and 14 tall, centred in the panel. */
const BODY = { x: 16, y: 24, w: 16, h: 14 };

/** Shackle angle per frame, in degrees. 90 = fully open, 0 = shut. */
const ANGLES = [90, 90, 68, 46, 26, 10, 2, 0, 0, 30, 66, 90];

/** The frame the shackle actually lands on. */
const CLICK = 7;

function inShackle(a: number, b: number) {
  // the two legs, which run straight up from the hinge
  if (b >= -7 && b <= 0.5) {
    if ((a >= -9 && a <= -7) || (a >= -1 && a <= 1)) return true;
  }
  // the arch: the upper half of a 2-cell ring, joining the legs
  const db = b + 7;
  if (db <= 0) {
    const d = Math.hypot(a + 4, db);
    if (d >= 3 && d <= 5) return true;
  }
  return false;
}

function drawLock({ set, rect }: Grid, frame: number) {
  const angle = (ANGLES[frame % ANGLES.length] * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  // body, with the corners taken off
  rect(BODY.x, BODY.y, BODY.w, BODY.h);
  set(BODY.x, BODY.y, false);
  set(BODY.x + BODY.w - 1, BODY.y, false);
  set(BODY.x, BODY.y + BODY.h - 1, false);
  set(BODY.x + BODY.w - 1, BODY.y + BODY.h - 1, false);

  // keyhole: a round head over a slot, centred on both axes
  // [row from the body's top, first lit x, last lit x] — the body is 16 × 14
  const hole: [number, number, number][] = [
    [4, 7, 8],
    [5, 6, 9],
    [6, 6, 9],
    [7, 7, 8],
    [8, 7, 8],
    [9, 7, 8],
  ];
  for (const [row, from, to] of hole) {
    for (let x = from; x <= to; x++) set(BODY.x + x, BODY.y + row, false);
  }

  // the shackle, sampled cell by cell so the arch stays solid as it turns
  for (let y = 8; y < 30; y++) {
    for (let x = 10; x < 46; x++) {
      const px = x + 0.5 - HINGE.x;
      const py = y + 0.5 - HINGE.y;
      if (inShackle(px * cos + py * sin, py * cos - px * sin)) set(x, y);
    }
  }

  // it clicks shut, and a couple of pixels fly off the landing corner
  if (frame === CLICK || frame === CLICK + 1) {
    const burst = frame === CLICK;
    set(burst ? 18 : 17, 23);
    set(burst ? 17 : 16, burst ? 22 : 21);
  }
}

export default function LockMatrix() {
  // reduced motion gets the lock shut, without the click's sparks
  return <PixelPanel draw={drawLock} stillFrame={6} small />;
}
