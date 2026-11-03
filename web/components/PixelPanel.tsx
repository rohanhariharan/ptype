"use client";

import { useEffect, useRef } from "react";

/**
 * A one-bit panel: every cell is either lit, unlit, or the single accent.
 *
 * The canvas is drawn at 3px per cell so each logical pixel is a 2×2 dot with a
 * 1px gap, then scaled with `image-rendering: pixelated`. Twelve frames, eight
 * per second — the cadence of an old matrix display, not a modern tween.
 */

export interface Grid {
  set(x: number, y: number, on?: boolean): void;
  rect(x: number, y: number, w: number, h: number, on?: boolean): void;
  /** The one coloured pixel class: used only where a cell must stand out. */
  accent(x: number, y: number): void;
}

const CELL = 3;
const FRAMES = 12;
const FRAME_MS = 125;

export default function PixelPanel({
  draw,
  stillFrame = 0,
  small = false,
  cols = 48,
  rows = 48,
  frames = FRAMES,
  className,
}: {
  draw: (grid: Grid, frame: number) => void;
  stillFrame?: number;
  small?: boolean;
  cols?: number;
  rows?: number;
  /** Frames in one loop. Slower scenes use more of them. */
  frames?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = cols * CELL;
    canvas.height = rows * CELL;
    ctx.imageSmoothingEnabled = false;

    const grid = new Uint8Array(cols * rows);
    const set = (x: number, y: number, on = true) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return;
      grid[y * cols + x] = on ? 1 : 0;
    };
    const rect = (x: number, y: number, w: number, h: number, on = true) => {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, on);
    };
    const accent = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return;
      grid[y * cols + x] = 2;
    };

    const paint = (frame: number) => {
      grid.fill(0);
      draw({ set, rect, accent }, frame);

      const dark = document.documentElement.dataset.theme === "dark";
      const bg = dark ? "#0b0b0b" : "#ffffff";
      const off = dark ? "#232323" : "#ffffff";
      const on = dark ? "#f4f2ea" : "#1e1e1e";
      const ember =
        getComputedStyle(document.documentElement).getPropertyValue("--ember").trim() || "#33568c";

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cols * CELL, rows * CELL);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const cell = grid[y * cols + x];
          ctx.fillStyle = cell === 2 ? ember : cell ? on : off;
          ctx.fillRect(x * CELL, y * CELL, CELL - 1, CELL - 1);
        }
      }
    };

    let raf = 0;
    let last = -1;
    let lastFrame = stillFrame;

    const observer = new MutationObserver(() => paint(lastFrame));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paint(lastFrame);
      return () => observer.disconnect();
    }

    const loop = (now: number) => {
      const f = Math.floor(now / FRAME_MS) % frames;
      if (f !== last) {
        last = f;
        lastFrame = f;
        paint(f);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [draw, stillFrame, cols, rows, frames]);

  const cls = `pixel-panel${small ? " sm" : ""}${className ? ` ${className}` : ""}`;

  return <canvas ref={ref} className={cls} style={{ aspectRatio: `${cols} / ${rows}` }} aria-hidden="true" />;
}
