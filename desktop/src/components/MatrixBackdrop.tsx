import { useEffect, useRef } from "react";
import * as fujiDawnLake from "../art/pieces/fuji-dawn-lake.js";
import * as summitCloudSea from "../art/pieces/summit-cloud-sea.js";
import * as starryRidge from "../art/pieces/starry-ridge.js";
import * as ripplePond from "../art/pieces/ripple-pond.js";
import * as spiralGalaxy from "../art/pieces/spiral-galaxy.js";
import * as blackHole from "../art/pieces/black-hole.js";
import * as metaballs from "../art/pieces/metaballs.js";
import * as doubleHelix from "../art/pieces/double-helix.js";

/**
 * The start surface, in colour.
 *
 * Three MIT-licensed scenes from ascii-magic-art run behind the prompt, five
 * seconds each. Their pieces draw characters *and* colour keys; this renders
 * both into the app's dot matrix — a 2px dot in a 3px cell, the same panel
 * PixelMatrix draws — at full colour, scaled to fill the page.
 */

interface Piece {
  meta: { cols: number; rows: number; fps: number; slug: string; palette?: Record<string, string> };
  /** A frame is a string of rows, plus colour keys when the piece uses them. */
  default: () => (t: number) => { text: string; color?: string } | string;
}

const CATALOGUE: { slug: string; piece: Piece }[] = [
  { slug: "fuji-dawn-lake", piece: fujiDawnLake as unknown as Piece },
  { slug: "summit-cloud-sea", piece: summitCloudSea as unknown as Piece },
  { slug: "starry-ridge", piece: starryRidge as unknown as Piece },
  { slug: "ripple-pond", piece: ripplePond as unknown as Piece },
  { slug: "spiral-galaxy", piece: spiralGalaxy as unknown as Piece },
  { slug: "black-hole", piece: blackHole as unknown as Piece },
  { slug: "metaballs", piece: metaballs as unknown as Piece },
  { slug: "double-helix", piece: doubleHelix as unknown as Piece },
];

export const BACKDROP_SCENES = [
  { slug: "fuji-dawn-lake", name: "Fuji Dawn Lake" },
  { slug: "summit-cloud-sea", name: "Summit Cloud Sea" },
  { slug: "starry-ridge", name: "Starry Ridge" },
  { slug: "ripple-pond", name: "Ripple Pond" },
  { slug: "spiral-galaxy", name: "Spiral Galaxy" },
  { slug: "black-hole", name: "Black Hole" },
  { slug: "metaballs", name: "Metaballs" },
  { slug: "double-helix", name: "Double Helix" },
];

/** One cell is 3 buffer pixels: a 2px dot and a 1px gap, as PixelMatrix draws. */
const CELL = 3;
/** Out, then in: a dip through the page rather than a dissolve between two. */
const FADE = 900;

export interface BackdropOptions {
  /** 0.2 – 1. The panel's opacity once it is on screen. */
  brightness: number;
  /** ms one scene holds before the dip. */
  hold: number;
  /** Cells across the page: 192, 288 or 384. */
  detail: number;
  /** Slugs to cycle. Empty means all of them. */
  scenes: string[];
  /** Hold one frame and never advance. */
  still: boolean;
}

export const BACKDROP_DEFAULTS: BackdropOptions = {
  brightness: 0.95,
  hold: 5000,
  detail: 384,
  scenes: [],
  still: false,
};

/** Character → how solid the dot is. */
const INK: Record<string, number> = { " ": 0, "░": 0.32, "▒": 0.52, "▓": 0.76, "█": 1 };
const inkOf = (ch: string) => INK[ch] ?? 0.55;

function shuffle<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length === 6) {
    return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
  }
  return [238, 241, 246];
}

function inkColour(el: HTMLElement): [number, number, number] {
  const raw = getComputedStyle(el).getPropertyValue("--ink").trim() || "#eef1f6";
  if (raw.startsWith("#")) return hexToRgb(raw);
  const nums = raw.match(/\d+/g);
  return nums && nums.length >= 3 ? [Number(nums[0]), Number(nums[1]), Number(nums[2])] : [238, 241, 246];
}

export default function MatrixBackdrop({ options = BACKDROP_DEFAULTS }: { options?: BackdropOptions }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const chosen = options.scenes.length
      ? CATALOGUE.filter((entry) => options.scenes.includes(entry.slug))
      : CATALOGUE;
    const scenes = shuffle(chosen.length ? chosen : CATALOGUE).map(({ piece }) => {
      // each piece carries its own palette: single-char key → hex
      const palette = new Map<string, [number, number, number]>();
      for (const [key, hex] of Object.entries(piece.meta.palette ?? {})) palette.set(key, hexToRgb(hex));
      return { piece, draw: piece.default(), palette };
    });
    const still = options.still || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const HOLD = Math.max(1500, options.hold);
    const COLUMNS = Math.max(96, Math.min(512, options.detail));

    let cols = COLUMNS;
    let rows = 120;
    let buffer: ImageData;
    let fallback: [number, number, number] = [238, 241, 246];

    const build = () => {
      const host = canvas.parentElement?.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(host?.width ?? window.innerWidth));
      const cssH = Math.max(1, Math.round(host?.height ?? window.innerHeight));

      cols = COLUMNS;
      rows = Math.max(8, Math.round(COLUMNS * (cssH / cssW)));
      canvas.width = cols * CELL;
      canvas.height = rows * CELL;
      ctx.imageSmoothingEnabled = false;
      buffer = ctx.createImageData(canvas.width, canvas.height);
      fallback = inkColour(canvas);
    };

    /** Stamp one scene into the buffer, colour and all. */
    const stamp = (index: number, t: number, weight: number) => {
      if (weight <= 0) return;
      const raw = scenes[index].draw(t);
      const frame = typeof raw === "string" ? { text: raw } : raw;
      const text = String(frame.text ?? "").split("\n");
      const colour = String(frame.color ?? "").split("\n");
      const { cols: pc, rows: pr } = scenes[index].piece.meta;
      const palette = scenes[index].palette;
      const data = buffer.data;

      // Cap the upscale: a 30-row piece stretched to fill the page becomes
      // horizontal bands, so past 3x the art is centred rather than blown up.
      const scale = Math.min(rows / pr, 6);
      const originX = (cols - pc * scale) / 2;
      const originY = (rows - pr * scale) / 2;

      for (let ty = 0; ty < rows; ty++) {
        const py = Math.floor((ty - originY) / scale);
        if (py < 0 || py >= text.length) continue;
        const line = text[py] ?? "";
        const keys = colour[py] ?? "";
        for (let tx = 0; tx < cols; tx++) {
          const px = Math.floor((tx - originX) / scale);
          if (px < 0 || px >= line.length) continue;
          const value = inkOf(line[px]);
          if (value <= 0) continue;
          const [r, g, b] = palette.get(keys[px] ?? " ") ?? fallback;
          const alpha = value * weight;

          // the dot, with the gap left empty
          for (let dy = 0; dy < 2; dy++) {
            let at = ((ty * CELL + dy) * canvas.width + tx * CELL) * 4;
            for (let dx = 0; dx < 2; dx++) {
              const existing = data[at + 3] / 255;
              data[at] = r;
              data[at + 1] = g;
              data[at + 2] = b;
              // screen the two layers so a cross-fade never darkens
              data[at + 3] = Math.round((1 - (1 - existing) * (1 - alpha)) * 255);
              at += 4;
            }
          }
        }
      }
    };

    let frame = 0;
    let started = performance.now();
    let current = 0;
    let next = 1 % scenes.length;
    let fadeAt = 0;
    let nextStart = 0;

    const MIN_FRAME = 1000 / 15;
    let painted = 0;

    /** One frame. Kept separate so a bad frame can never stop the loop. */
    const paintFrame = (now: number) => {
      const elapsed = now - started;
      const fading = fadeAt > 0;
      const progress = fading ? Math.min(1, (now - fadeAt) / FADE) : 0;

      buffer.data.fill(0);
      // the outgoing scene goes first, the incoming one arrives after it
      const fadeOut = fading ? Math.max(0, 1 - progress * 2) : 1;
      const fadeIn = fading ? Math.max(0, progress * 2 - 1) : 0;
      stamp(current, elapsed / 1000, fadeOut);
      if (fading) {
        stamp(next, (now - nextStart) / 1000, fadeIn);
        if (progress >= 1) {
          current = next;
          next = (next + 1) % scenes.length;
          started = now;
          fadeAt = 0;
        }
      } else if (elapsed >= HOLD && scenes.length > 1) {
        fadeAt = now;
        nextStart = now;
      }

      ctx.putImageData(buffer, 0, 0);
      if (canvas.dataset.ready !== "1") {
        // one frame later, so the browser has a "from" value to animate from
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            canvas.dataset.ready = "1";
          });
        });
      }
    };

    const render = (now: number) => {
      if (now - painted < MIN_FRAME) {
        frame = requestAnimationFrame(render);
        return;
      }
      painted = now;
      try {
        paintFrame(now);
      } catch (err) {
        // A scene that throws once must not freeze the panel for good.
        console.error("matrix backdrop frame failed", err);
      }
      frame = requestAnimationFrame(render);
    };

    const paintStill = () => {
      buffer.data.fill(0);
      stamp(current, 7.5, 1);
      ctx.putImageData(buffer, 0, 0);
    };

    build();
    if (still) {
      paintStill();
      canvas.dataset.ready = "1";
    } else {
      frame = requestAnimationFrame(render);
    }

    const onResize = () => {
      build();
      if (still) paintStill();
    };
    const onVisibility = () => {
      if (still) return;
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(render);
    };

    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // A change to any of these rebuilds the panel from scratch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.brightness, options.hold, options.detail, options.still, options.scenes.join(",")]);

  return (
    <canvas
      ref={ref}
      className="matrix-backdrop"
      aria-hidden="true"
      style={{ ["--art-opacity" as string]: String(options.brightness) } as React.CSSProperties}
    />
  );
}
