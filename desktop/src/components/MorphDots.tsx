import { useEffect, useRef } from "react";

/** A small 3D cloud of points that rotates and morphs between shapes.
 *
 *  Drawn on a canvas so it stays crisp at any size and costs nothing when the
 *  component is unmounted. The shapes share one point count, so the morph is a
 *  straight point-to-point interpolation rather than a cross-fade.
 */

type V3 = [number, number, number];

const COUNT = 48;
const MORPH_MS = 2200;
const HOLD_MS = 900;

const SHAPES: V3[][] = [];
SHAPES.push(sphere());
SHAPES.push(cube());
SHAPES.push(torus());
SHAPES.push(helix());

/** Evenly spread points on a unit sphere (Fibonacci lattice). */
function sphere(): V3[] {
  const points: V3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < COUNT; i++) {
    const y = 1 - (i / (COUNT - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    points.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
  }
  return points;
}

/** Points spread along the twelve edges of a cube. */
function cube(): V3[] {
  const corners: V3[] = [
    [-1, -1, -1],
    [1, -1, -1],
    [1, 1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1],
  ];
  const edges: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const points: V3[] = [];
  for (let i = 0; i < COUNT; i++) {
    const edge = edges[i % edges.length];
    const step = Math.floor(i / edges.length);
    const perEdge = Math.ceil(COUNT / edges.length);
    const t = (step + 0.5) / perEdge;
    const a = corners[edge[0]];
    const b = corners[edge[1]];
    points.push([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ]);
  }
  return points;
}

/** A dotted donut: an 8 x 6 lattice around a torus. */
function torus(): V3[] {
  const major = 1;
  const minor = 0.44;
  const around = 8;
  const through = COUNT / around;
  const points: V3[] = [];
  for (let i = 0; i < COUNT; i++) {
    const u = ((i % around) / around) * Math.PI * 2;
    const v = (Math.floor(i / around) / through) * Math.PI * 2;
    const ring = major + minor * Math.cos(v);
    points.push([ring * Math.cos(u), minor * Math.sin(v), ring * Math.sin(u)]);
  }
  return points;
}

/** Two intertwined strands, like a dotted double helix. */
function helix(): V3[] {
  const points: V3[] = [];
  const strands = 2;
  const per = COUNT / strands;
  for (let s = 0; s < strands; s++) {
    for (let i = 0; i < per; i++) {
      const t = i / (per - 1);
      const angle = t * Math.PI * 4 + s * Math.PI;
      const radius = 0.56;
      points.push([
        Math.cos(angle) * radius,
        (t - 0.5) * 2.2,
        Math.sin(angle) * radius,
      ]);
    }
  }
  return points;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export default function MorphDots({ size = 18 }: { size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let ember = "#5f88c6";
    let halo = "#a6e8ff";
    const readColors = () => {
      const styles = getComputedStyle(canvas);
      ember = styles.getPropertyValue("--ember").trim() || ember;
      halo = styles.getPropertyValue("--r4").trim() || halo;
    };
    readColors();
    const observer = new MutationObserver(readColors);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode", "class", "style"],
    });

    const center = size / 2;
    const scale = size * 0.33;
    const dot = Math.max(0.6, size * 0.042);
    const perspective = 3.1;

    const paint = (points: V3[], angleY: number, angleX: number) => {
      ctx.clearRect(0, 0, size, size);
      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);

      const projected = points.map(([x, y, z]) => {
        const rx = x * cosY - z * sinY;
        const rz = x * sinY + z * cosY;
        const ry = y * cosX - rz * sinX;
        const rz2 = y * sinX + rz * cosX;
        const depth = perspective / (perspective - rz2);
        return {
          x: center + rx * depth * scale,
          y: center + ry * depth * scale,
          z: rz2,
        };
      });

      // Back to front so nearer dots sit on top of the cloud.
      projected.sort((a, b) => a.z - b.z);
      for (const point of projected) {
        const t = Math.max(0, Math.min(1, (point.z + 1.35) / 2.7));
        const radius = dot * (0.7 + 0.55 * t);
        ctx.globalAlpha = 0.42 + 0.55 * t;
        ctx.fillStyle = t > 0.72 ? halo : ember;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      paint(SHAPES[0], 0.6, 0.28);
      return () => observer.disconnect();
    }

    let frame = 0;
    let from = 0;
    let to = 1;
    let phase: "hold" | "morph" = "hold";
    let segmentStart = performance.now();
    const origin = segmentStart;
    const blended: V3[] = SHAPES[0].map(() => [0, 0, 0]);

    const drawFrame = (now: number) => {
      const elapsed = now - segmentStart;
      if (phase === "hold") {
        if (elapsed > HOLD_MS) {
          phase = "morph";
          segmentStart = now;
        }
      } else if (elapsed > MORPH_MS) {
        from = to;
        to = (to + 1) % SHAPES.length;
        phase = "hold";
        segmentStart = now;
      }

      let points = SHAPES[from];
      if (phase === "morph") {
        const t = easeInOutCubic(Math.min(1, elapsed / MORPH_MS));
        const a = SHAPES[from];
        const b = SHAPES[to];
        for (let i = 0; i < COUNT; i++) {
          blended[i][0] = a[i][0] + (b[i][0] - a[i][0]) * t;
          blended[i][1] = a[i][1] + (b[i][1] - a[i][1]) * t;
          blended[i][2] = a[i][2] + (b[i][2] - a[i][2]) * t;
        }
        points = blended;
      }

      const spin = (now - origin) * 0.00045;
      paint(points, spin, 0.34 + Math.sin((now - origin) * 0.0006) * 0.16);
      frame = requestAnimationFrame(drawFrame);
    };

    frame = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      className="morph-dots"
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}
