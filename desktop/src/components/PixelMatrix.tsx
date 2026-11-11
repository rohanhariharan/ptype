import { useEffect, useRef } from "react";

/** A one-bit dot-matrix panel, ported from the website.
 *
 *  Each cell is drawn at 3px (a 2px dot with a 1px gap) and scaled with
 *  `image-rendering: pixelated`, so every logical pixel stays visible. Twelve
 *  frames at 125ms — a matrix display cadence, not a modern tween.
 */

export interface Grid {
  set(x: number, y: number, on?: boolean): void;
  rect(x: number, y: number, w: number, h: number, on?: boolean): void;
  /** The one coloured cell class: used only where a cell must stand out. */
  accent(x: number, y: number): void;
  /** A hole in a filled shape, so the surface behind the panel shows through. */
  hole(x: number, y: number): void;
}

const CELL = 3;

export default function PixelMatrix({
  draw,
  cols,
  rows,
  frames = 12,
  stillFrame = 0,
  className,
}: {
  draw: (grid: Grid, frame: number) => void;
  cols: number;
  rows: number;
  /** Frames in one loop. Slower scenes use more of them. */
  frames?: number;
  stillFrame?: number;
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
    const put = (x: number, y: number, value: number) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return;
      grid[y * cols + x] = value;
    };
    const set = (x: number, y: number, on = true) => put(x, y, on ? 1 : 0);
    const rect = (x: number, y: number, w: number, h: number, on = true) => {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, on);
    };
    const accent = (x: number, y: number) => put(x, y, 2);
    const hole = (x: number, y: number) => put(x, y, 3);

    const paint = (frame: number) => {
      grid.fill(0);
      draw({ set, rect, accent, hole }, frame);

      const styles = getComputedStyle(canvas);
      const ink = styles.getPropertyValue("--ink").trim() || "#eef1f6";
      const faint = styles.getPropertyValue("--faint").trim() || "#616b7c";
      const ember = styles.getPropertyValue("--ember").trim() || "#5f88c6";

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const cell = grid[y * cols + x];
          if (cell === 3) continue;
          if (cell === 0) {
            ctx.globalAlpha = 0.22;
            ctx.fillStyle = faint;
          } else if (cell === 2) {
            ctx.globalAlpha = 1;
            ctx.fillStyle = ember;
          } else {
            ctx.globalAlpha = 1;
            ctx.fillStyle = ink;
          }
          ctx.fillRect(x * CELL, y * CELL, CELL - 1, CELL - 1);
        }
      }
      ctx.globalAlpha = 1;
    };

    let raf = 0;
    let last = -1;
    let lastFrame = stillFrame;

    const observer = new MutationObserver(() => paint(lastFrame));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-mode", "class", "style"],
    });

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paint(lastFrame);
      return () => observer.disconnect();
    }

    const loop = (now: number) => {
      const f = Math.floor(now / 125) % frames;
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

  return (
    <canvas
      ref={ref}
      className={`pixel-matrix${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    />
  );
}
