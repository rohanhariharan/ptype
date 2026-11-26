"use client";

import { useEffect, useRef } from "react";

/**
 * The hero scene: a small room at night, drawn on a cell grid and lit only by
 * the screen on the desk. The screen writes code and never finishes — lines
 * arrive, scroll up, and keep coming.
 *
 * One canvas pixel is one cell: the room is drawn at 450 × 237 and scaled up
 * with image-rendering: pixelated. No assets, no filters, no easing curves.
 */

type Palette = {
  paper: string;
  ink: string;
  screen: string;
  shade: string;
  mist: string;
  glow: string;
  blue: string;
  blueSoft: string;
  sky: string[];
};

/** The room inverts with the page: ink on paper by day, paper on ink by night. */
const PALETTES: Record<"light" | "dark", Palette> = {
  light: {
    paper: "#f7f5ef",
    ink: "#16150f",
    screen: "#0b0a07",
    shade: "#e6e1d2",
    mist: "#dcd6c6",
    glow: "#fffdf6",
    blue: "#42679f",
    blueSoft: "#6a93d2",
    sky: ["#2c4a73", "#0f0f14", "#8fa6c4"],
  },
  dark: {
    paper: "#0f1012",
    ink: "#f4f1e9",
    screen: "#07080a",
    shade: "#26272b",
    mist: "#3f4249",
    glow: "#f4f1e9",
    blue: "#5f88c6",
    blueSoft: "#86a9dc",
    sky: ["#1e3752", "#08090d", "#5a708a"],
  },
};

const W = 450;
const H = 237;

/* Narrow screens crop to the desk, so the monitor and the cat stay readable. */
const NARROW = { x: 200, y: 114, w: 178, h: 98 };

/* The screen: six lines, one starting every second, each typed in under a
   second. Lines push the older ones up and out. */
const ROWS = 6;
const ROW_TOP = 147;
const ROW_PITCH = 3;
const ROW_X = 252;
const ROW_MAX = 24;
const ROW_EVERY = 1250;
const ROW_TYPE = 860;

const rnd = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export default function RoomHero() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const narrow = window.matchMedia("(max-width: 760px)");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    let C: Palette = PALETTES[theme()];
    let view = { x: 0, y: 0, w: W, h: H };
    let raf = 0;
    let last = 0;

    const setup = () => {
      view = narrow.matches ? { ...NARROW } : { x: 0, y: 0, w: W, h: H };
      canvas.width = view.w;
      canvas.height = view.h;
    };

    const clear = (color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, view.w, view.h);
    };
    const px = (x: number, y: number, color: string) => {
      const cx = x - view.x;
      const cy = y - view.y;
      if (cx < 0 || cy < 0 || cx >= view.w || cy >= view.h) return;
      ctx.fillStyle = color;
      ctx.fillRect(cx, cy, 1, 1);
    };
    const box = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x - view.x, y - view.y, w, h);
    };
    const disc = (cx: number, cy: number, r: number, color: string) => {
      for (let dy = -r + 1; dy <= r - 1; dy += 1) {
        const w = Math.round(Math.sqrt(r * r - dy * dy));
        box(cx - w, cy + dy, w * 2 + 1, 1, color);
      }
    };

    /** The room itself. Only the screen and the life in it move. */
    const drawRoom = () => {
      clear(C.paper);

      /* a floor with the wear of a room someone actually uses */
      box(0, 206, W, 1, C.shade);
      for (let y = 207; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          if (rnd(x * 91 + y * 7) < 0.007) px(x, y, C.shade);
        }
      }

      /* the window: the only part of the room that is not this room */
      box(330, 42, 70, 70, C.ink);
      box(333, 45, 64, 64, C.sky[1]);
      [
        [342, 58],
        [354, 74],
        [388, 56],
        [378, 88],
        [344, 96],
        [390, 100],
        [360, 52],
      ].forEach(([x, y]) => px(x, y, C.glow));
      disc(376, 60, 3, C.glow);
      box(364, 45, 2, 64, C.ink); // mullion
      box(326, 112, 78, 2, C.ink); // sill

      /* a print on the wall: a sun going down over a line of land */
      box(296, 60, 26, 40, C.ink);
      box(299, 63, 20, 34, C.paper);
      disc(309, 74, 5, C.ink); // sun
      box(299, 86, 20, 1, C.ink); // horizon
      box(303, 90, 12, 1, C.ink); // land

      /* the shelf */
      box(302, 128, 74, 2, C.ink);
      box(306, 130, 2, 4, C.ink);
      box(372, 130, 2, 4, C.ink);
      for (let i = 0; i < 4; i += 1) box(304 + i * 8, 122, 6, 6, C.ink);

      /* desk */
      box(170, 170, 230, 3, C.ink);
      box(174, 173, 222, 1, C.shade);
      box(178, 173, 4, 33, C.ink);
      box(388, 173, 4, 33, C.ink);

      /* monitor */
      box(246, 142, 58, 27, C.ink);
      box(249, 145, 52, 21, C.screen);
      box(271, 169, 8, 1, C.ink);

      /* plant */
      box(206, 159, 20, 2, C.ink);
      box(209, 161, 14, 9, C.ink);
      box(214, 149, 3, 10, C.ink); // stem
      box(217, 149, 7, 3, C.ink); // right leaf
      box(223, 146, 4, 3, C.ink);
      box(206, 152, 8, 3, C.ink); // left leaf
      box(203, 149, 4, 3, C.ink);
      box(212, 140, 6, 3, C.ink); // top leaf
      box(215, 137, 4, 3, C.ink);
      box(211, 145, 8, 2, C.ink);
      box(205, 143, 6, 2, C.ink);

      /* mug */
      box(316, 160, 11, 10, C.ink);
      box(318, 162, 7, 1, C.paper);
      box(327, 163, 2, 5, C.ink);
      box(329, 164, 1, 3, C.ink);
    };

    const drawCat = (t: number) => {
      const blink = t % 7400 < 140;
      const sway = Math.sin(t / 640);
      box(346, 158, 20, 11, C.ink); // body
      box(340, 148, 12, 11, C.ink); // head
      box(340, 145, 3, 3, C.ink); // ears
      box(348, 145, 3, 3, C.ink);
      if (!blink) {
        box(342, 152, 2, 2, C.paper);
        box(347, 152, 2, 2, C.paper);
      }
      box(343, 156, 2, 1, C.paper); // nose
      box(344, 168, 6, 2, C.ink); // paws
      box(356, 168, 6, 2, C.ink);
      box(366, 162, 4, 7, C.ink); // tail, up the side of the body
      box(369, 157, 3, 6, C.ink);
      box(371, 152 + (sway > 0.2 ? 1 : 0), 3, 6, C.ink);
      box(369, 149 + (sway > 0.2 ? 1 : 0), 3, 4, C.ink);
    };

    /** Two thin puffs of steam, because someone is sitting here. */
    const drawSteam = (t: number) => {
      for (let i = 0; i < 2; i += 1) {
        const phase = ((t / 2800 + i * 0.5) % 1 + 1) % 1;
        for (let k = 0; k < 7; k += 1) {
          const y = Math.round(158 - phase * 9 - k);
          if (y < 142) continue;
          const x = Math.round(319 + i * 4 + Math.sin((y + i * 6) / 2.4) * 1.4);
          if (k > 4 && (Math.floor(t / 180) + k) % 3 === 0) continue;
          px(x, y, C.mist);
        }
      }
    };

    /** The screen: lines of work arriving, scrolling up, never finished. */
    const drawScreen = (t: number) => {
      const started = ROWS - 1 + Math.floor(t / ROW_EVERY);
      const typing = clamp01((t % ROW_EVERY) / ROW_TYPE);

      for (let j = 0; j < ROWS; j += 1) {
        const line = started - (ROWS - 1 - j);
        if (line < 0) continue;
        const progress = line === started ? typing : 1;
        const len = 10 + Math.floor(rnd(line * 13 + 7) * 11);
        const shown = Math.ceil(len * progress);
        const y = ROW_TOP + j * ROW_PITCH;
        for (let i = 0; i < shown; i += 1) {
          box(ROW_X + i * 2, y, 2, 2, i > shown - 3 ? C.blue : C.blueSoft);
        }
        if (line === started) {
          const cursor = shown > 0 ? shown : 0;
          if (Math.floor(t / 320) % 2 === 0 && cursor < ROW_MAX) {
            box(ROW_X + cursor * 2, y, 2, 2, C.blue);
          }
        }
      }
    };

    const render = (t: number) => {
      drawRoom();
      drawScreen(t);
      drawSteam(t);
      drawCat(t);
    };

    const STILL = 2600; // a full screen, mid-line

    const start = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 50) return; // 20 fps: pixel art should not look smooth
      last = now;
      render(now - start);
    };

    const begin = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (reduce.matches) render(STILL);
      else raf = requestAnimationFrame(frame);
    };

    setup();
    begin();

    const onResize = () => {
      setup();
      begin();
    };
    narrow.addEventListener("change", onResize);
    reduce.addEventListener("change", begin);

    /* The room follows the page when the theme flips. */
    const onTheme = () => {
      C = PALETTES[theme()];
      if (!raf) render(reduce.matches ? STILL : performance.now() - start);
    };
    const themeWatch = new MutationObserver(onTheme);
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    /* Stop drawing when the hero has scrolled away. */
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          cancelAnimationFrame(raf);
          raf = 0;
        } else if (!reduce.matches && !raf) {
          begin();
        }
      },
      { threshold: 0.01 },
    );
    io.observe(canvas);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      themeWatch.disconnect();
      narrow.removeEventListener("change", onResize);
      reduce.removeEventListener("change", begin);
    };
  }, []);

  return <canvas ref={ref} className="room-scene" aria-hidden="true" />;
}
