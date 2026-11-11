"use client";

import { useEffect, useMemo, useRef } from "react";
import styles from "./ThinkingCloud.module.css";

/** The new thinking indicator, drawn live: a cloud of points that turns and
 *  re-forms through a sphere, cube, torus and helix. The app ships this as a
 *  small GIF; here it is a real canvas animation so it stays sharp at size. */

const MORPH_MS = 2200;
const HOLD_MS = 900;
const SEGMENT_MS = MORPH_MS + HOLD_MS;
const PERSPECTIVE = 3.1;

type V3 = [number, number, number];

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function sphere(count: number): V3[] {
  const points: V3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    points.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
  }
  return points;
}

function cube(count: number): V3[] {
  const corners: V3[] = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const points: V3[] = [];
  const per = Math.ceil(count / edges.length);
  for (let i = 0; i < count; i++) {
    const [a, b] = edges[i % edges.length];
    const t = (Math.floor(i / edges.length) + 0.5) / per;
    points.push([
      corners[a][0] + (corners[b][0] - corners[a][0]) * t,
      corners[a][1] + (corners[b][1] - corners[a][1]) * t,
      corners[a][2] + (corners[b][2] - corners[a][2]) * t,
    ]);
  }
  return points;
}

function torus(count: number): V3[] {
  const major = 1;
  const minor = 0.44;
  const around = 12;
  const through = count / around;
  const points: V3[] = [];
  for (let i = 0; i < count; i++) {
    const u = ((i % around) / around) * Math.PI * 2;
    const v = (Math.floor(i / around) / through) * Math.PI * 2;
    const ring = major + minor * Math.cos(v);
    points.push([ring * Math.cos(u), minor * Math.sin(v), ring * Math.sin(u)]);
  }
  return points;
}

function helix(count: number): V3[] {
  const points: V3[] = [];
  const strands = 2;
  const per = count / strands;
  for (let s = 0; s < strands; s++) {
    for (let i = 0; i < per; i++) {
      const t = i / (per - 1);
      const angle = t * Math.PI * 4 + s * Math.PI;
      points.push([Math.cos(angle) * 0.56, (t - 0.5) * 2.2, Math.sin(angle) * 0.56]);
    }
  }
  return points;
}

function normalize(points: V3[]): V3[] {
  const radius = Math.max(...points.map(([x, y, z]) => Math.hypot(x, y, z)));
  return points.map(([x, y, z]) => [x / radius, y / radius, z / radius]);
}

const buildShapes = (count: number) => [sphere(count), cube(count), torus(count), helix(count)].map(normalize);

function rgb(value: string): [number, number, number] {
  const hex = value.trim().replace("#", "");
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  const m = value.match(/\d+/g);
  return m && m.length >= 3 ? [Number(m[0]), Number(m[1]), Number(m[2])] : [0, 0, 0];
}

export default function ThinkingCloud({
  points = 72,
  bare = false,
  dotScale = 0.0105,
}: {
  points?: number;
  bare?: boolean;
  dotScale?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shapes = useMemo(() => buildShapes(points), [points]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let far = [139, 139, 134];
    let near = [95, 136, 198];
    const readColors = () => {
      const s = getComputedStyle(canvas);
      far = rgb(s.getPropertyValue("--faint"));
      near = rgb(s.getPropertyValue("--mark"));
    };
    readColors();

    let size = 0;
    let raf = 0;
    let last = -1;

    const resize = () => {
      const next = Math.max(1, Math.round(canvas.clientWidth));
      if (next === size) return;
      size = next;
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(last < 0 ? 0 : last);
    };

    const paint = (frame: number) => {
      if (!size) return;
      const center = size / 2;
      const scale = size * 0.335;
      const dot = Math.max(1.3, size * dotScale);
      const segment = Math.floor(frame / SEGMENT_MS) % shapes.length;
      const local = frame % SEGMENT_MS;
      const progress = local < MORPH_MS ? ease(local / MORPH_MS) : 1;
      const from = shapes[segment];
      const to = shapes[(segment + 1) % shapes.length];
      const duration = SEGMENT_MS * shapes.length;
      const angleY = (frame / duration) * Math.PI * 2;
      const angleX = 0.34 + Math.sin((frame / duration) * Math.PI * 2) * 0.12;
      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);

      const projected = [];
      for (let i = 0; i < points; i++) {
        const x = from[i][0] + (to[i][0] - from[i][0]) * progress;
        const y = from[i][1] + (to[i][1] - from[i][1]) * progress;
        const z = from[i][2] + (to[i][2] - from[i][2]) * progress;
        const rx = x * cosY - z * sinY;
        const rz = x * sinY + z * cosY;
        const ry = y * cosX - rz * sinX;
        const rz2 = y * sinX + rz * cosX;
        const depth = PERSPECTIVE / (PERSPECTIVE - rz2);
        projected.push({
          x: center + rx * depth * scale,
          y: center + ry * depth * scale,
          z: rz2,
        });
      }
      projected.sort((a, b) => a.z - b.z);

      ctx.clearRect(0, 0, size, size);
      for (const point of projected) {
        const t = Math.max(0, Math.min(1, (point.z + 1.3) / 2.6));
        const mix = (i: number) => Math.round(far[i] + (near[i] - far[i]) * t);
        ctx.globalAlpha = 0.2 + 0.78 * t;
        ctx.fillStyle = `rgb(${mix(0)},${mix(1)},${mix(2)})`;
        ctx.beginPath();
        ctx.arc(point.x, point.y, dot * (0.65 + 0.5 * t), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const observer = new MutationObserver(() => {
      readColors();
      paint(last < 0 ? 0 : last);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (reduced) {
            paint(0);
            return;
          }
          if (!raf) {
            const loop = (now: number) => {
              const frame = now % (SEGMENT_MS * shapes.length);
              const bucket = Math.round(frame / 16) * 16;
              if (bucket !== last) {
                last = bucket;
                paint(bucket);
              }
              raf = requestAnimationFrame(loop);
            };
            raf = requestAnimationFrame(loop);
          }
        } else if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { threshold: 0.15 },
    );
    io.observe(canvas);

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    return () => {
      io.disconnect();
      ro.disconnect();
      observer.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [shapes, dotScale]);

  return (
    <div className={`${styles.stage}${bare ? ` ${styles.bare}` : ""}`}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
    </div>
  );
}
