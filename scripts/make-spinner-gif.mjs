#!/usr/bin/env node
/**
 * Render the dotted spinner to a small, seamlessly looping GIF.
 *
 *   node scripts/make-spinner-gif.mjs
 *
 * The output is desktop/public/spinner.gif, displayed at half its pixel size
 * (44px asset, 22px in the UI) so it stays sharp on retina screens.
 *
 * Shapes share one point count, so the morph is a point-to-point blend. The
 * object turns exactly one full revolution across the loop and ends on the
 * shape it started from, which makes the GIF loop without a seam.
 */
import { chromium } from 'playwright';
import gifenc from 'gifenc';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';

const { GIFEncoder, applyPalette, quantize } = gifenc;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'desktop/public/spinner.gif');

const SIZE = 44;
const COUNT = 48;
const FPS = 25;
const SEGMENT_MS = 1300;
const MORPH_MS = 1000;
const SHAPE_COUNT = 4;
const DURATION_MS = SEGMENT_MS * SHAPE_COUNT;
const FRAMES = Math.round((DURATION_MS / 1000) * FPS);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 200, height: 200 } });
await page.setContent(
  `<!doctype html><html><body style="margin:0;background:transparent"><canvas id="c" width="${SIZE}" height="${SIZE}"></canvas></body></html>`,
);

await page.evaluate(
  ({ SIZE, COUNT, MORPH_MS, SEGMENT_MS, DURATION_MS }) => {
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const sphere = () => {
      const points = [];
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < COUNT; i++) {
        const y = 1 - (i / (COUNT - 1)) * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = golden * i;
        points.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
      }
      return points;
    };

    const cube = () => {
      const corners = [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      ];
      const edges = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
      ];
      const points = [];
      const per = Math.ceil(COUNT / edges.length);
      for (let i = 0; i < COUNT; i++) {
        const [a, b] = edges[i % edges.length];
        const t = (Math.floor(i / edges.length) + 0.5) / per;
        points.push([
          corners[a][0] + (corners[b][0] - corners[a][0]) * t,
          corners[a][1] + (corners[b][1] - corners[a][1]) * t,
          corners[a][2] + (corners[b][2] - corners[a][2]) * t,
        ]);
      }
      return points;
    };

    const torus = () => {
      const major = 1;
      const minor = 0.44;
      const around = 8;
      const through = COUNT / around;
      const points = [];
      for (let i = 0; i < COUNT; i++) {
        const u = ((i % around) / around) * Math.PI * 2;
        const v = (Math.floor(i / around) / through) * Math.PI * 2;
        const ring = major + minor * Math.cos(v);
        points.push([ring * Math.cos(u), minor * Math.sin(v), ring * Math.sin(u)]);
      }
      return points;
    };

    const helix = () => {
      const points = [];
      const strands = 2;
      const per = COUNT / strands;
      for (let s = 0; s < strands; s++) {
        for (let i = 0; i < per; i++) {
          const t = i / (per - 1);
          const angle = t * Math.PI * 4 + s * Math.PI;
          points.push([Math.cos(angle) * 0.56, (t - 0.5) * 2.2, Math.sin(angle) * 0.56]);
        }
      }
      return points;
    };

    const shapes = [sphere(), cube(), torus(), helix()];

    // Every shape gets the same bounding radius. A raw cube reaches sqrt(3)
    // from the centre and a torus 1.44, which pushed them past the frame
    // edge mid-rotation; normalising keeps the whole cloud inside the GIF.
    const normalize = (points) => {
      const radius = Math.max(...points.map(([x, y, z]) => Math.hypot(x, y, z)));
      return points.map(([x, y, z]) => [x / radius, y / radius, z / radius]);
    };
    const fitted = shapes.map(normalize);

    const ctx = document.getElementById('c').getContext('2d');
    const center = SIZE / 2;
    const dot = SIZE * 0.044;
    // Worst-case perspective projection of a unit-radius cloud is ~1.057×.
    // Reserve the largest dot radius plus a few pixels of transparent border
    // so no rotation or morph frame is ever clipped by the GIF edge.
    const pad = SIZE * 0.05;
    const scale = (SIZE / 2 - dot * 1.3 - pad) / 1.057;
    const perspective = 3.1;
    const far = [51, 86, 140];
    const near = [166, 232, 255];
    const blended = fitted[0].map(() => [0, 0, 0]);

    const mix = (a, b, t) => Math.round(a + (b - a) * t);

    window.renderFrame = (timeMs) => {
      const angleY = (timeMs / DURATION_MS) * Math.PI * 2;
      const angleX = 0.34;
      const segment = Math.floor(timeMs / SEGMENT_MS) % fitted.length;
      const local = timeMs % SEGMENT_MS;
      const from = fitted[segment];
      const to = fitted[(segment + 1) % fitted.length];
      const progress = local < MORPH_MS ? ease(local / MORPH_MS) : 1;
      for (let i = 0; i < COUNT; i++) {
        blended[i][0] = from[i][0] + (to[i][0] - from[i][0]) * progress;
        blended[i][1] = from[i][1] + (to[i][1] - from[i][1]) * progress;
        blended[i][2] = from[i][2] + (to[i][2] - from[i][2]) * progress;
      }

      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);
      const projected = blended.map(([x, y, z]) => {
        const rx = x * cosY - z * sinY;
        const rz = x * sinY + z * cosY;
        const ry = y * cosX - rz * sinX;
        const rz2 = y * sinX + rz * cosX;
        const depth = perspective / (perspective - rz2);
        return { x: center + rx * depth * scale, y: center + ry * depth * scale, z: rz2 };
      });
      projected.sort((a, b) => a.z - b.z);

      ctx.clearRect(0, 0, SIZE, SIZE);
      for (const point of projected) {
        const t = Math.max(0, Math.min(1, (point.z + 1.35) / 2.7));
        const radius = dot * (0.7 + 0.55 * t);
        ctx.fillStyle = `rgb(${mix(far[0], near[0], t)},${mix(far[1], near[1], t)},${mix(far[2], near[2], t)})`;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      const data = ctx.getImageData(0, 0, SIZE, SIZE).data;
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < data.length; i += chunk) {
        binary += String.fromCharCode.apply(null, data.subarray(i, i + chunk));
      }
      return btoa(binary);
    };
  },
  { SIZE, COUNT, MORPH_MS, SEGMENT_MS, DURATION_MS },
);

const frames = [];
for (let i = 0; i < FRAMES; i++) {
  const time = (i / FRAMES) * DURATION_MS;
  const base64 = await page.evaluate((t) => window.renderFrame(t), time);
  frames.push(new Uint8Array(Buffer.from(base64, 'base64')));
}
await browser.close();

const pixels = SIZE * SIZE;
const all = new Uint8Array(pixels * 4 * frames.length);
frames.forEach((frame, i) => all.set(frame, i * pixels * 4));

const palette = quantize(all, 24, { format: 'rgba4444', oneBitAlpha: 128 });
const transparentIndex = palette.findIndex((color) => color[3] === 0);
if (transparentIndex < 0) {
  throw new Error('quantize dropped the transparent pixel; the GIF would have a background');
}

const gif = GIFEncoder();
frames.forEach((frame, i) => {
  const indexed = applyPalette(frame, palette, 'rgba4444');
  gif.writeFrame(indexed, SIZE, SIZE, {
    palette: i === 0 ? palette : undefined,
    delay: Math.round(1000 / FPS),
    repeat: i === 0 ? 0 : undefined,
    transparent: true,
    transparentIndex,
    dispose: 2,
  });
});
gif.finish();
writeFileSync(out, gif.bytes());

console.log(`✓ ${out} — ${FRAMES} frames, ${SIZE}x${SIZE}, ${(gif.bytes().length / 1024).toFixed(1)} KB`);
