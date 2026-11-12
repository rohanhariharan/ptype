import { useEffect, useMemo, useState } from "react";

/** A small, still 3D point shape — the same idea as the thinking cloud, but
 *  frozen. Each agent keeps one shape and one colour for its whole life. */
type V3 = [number, number, number];

const COUNT = 26;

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

function cube(): V3[] {
  const corners: V3[] = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ];
  const edges: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const points: V3[] = [];
  const perEdge = Math.ceil(COUNT / edges.length);
  for (let i = 0; i < COUNT; i++) {
    const edge = edges[i % edges.length];
    const a = corners[edge[0]];
    const b = corners[edge[1]];
    const t = (Math.floor(i / edges.length) + 0.5) / perEdge;
    points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return points;
}

function torus(): V3[] {
  const points: V3[] = [];
  const around = 9;
  for (let i = 0; i < COUNT; i++) {
    const u = ((i % around) / around) * Math.PI * 2;
    const v = (Math.floor(i / around) / Math.ceil(COUNT / around)) * Math.PI * 2;
    const ring = 1 + 0.42 * Math.cos(v);
    points.push([ring * Math.cos(u), 0.42 * Math.sin(v), ring * Math.sin(u)]);
  }
  return points;
}

function helix(): V3[] {
  const points: V3[] = [];
  for (let i = 0; i < COUNT; i++) {
    const t = i / (COUNT - 1);
    const a = t * Math.PI * 4;
    points.push([Math.cos(a) * 0.85, t * 2 - 1, Math.sin(a) * 0.85]);
  }
  return points;
}

function ring(): V3[] {
  return Array.from({ length: COUNT }, (_, i) => {
    const a = (i / COUNT) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a) * 0.28, Math.sin(a)] as V3;
  });
}

function spiral(): V3[] {
  return Array.from({ length: COUNT }, (_, i) => {
    const t = i / (COUNT - 1);
    const a = t * Math.PI * 5;
    const r = 0.25 + t * 0.75;
    return [Math.cos(a) * r, Math.sin(a) * r, t * 1.4 - 0.7] as V3;
  });
}

function grid(): V3[] {
  const side = 5;
  return Array.from({ length: COUNT }, (_, i) => {
    const x = (i % side) / (side - 1);
    const y = Math.floor(i / side) / (side - 1);
    return [x * 2 - 1, 0.35 * Math.sin(x * 6), y * 2 - 1] as V3;
  });
}

function octahedron(): V3[] {
  const verts: V3[] = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]];
  const edges: Array<[number, number]> = [
    [0, 1], [0, 2], [0, 3], [0, 4], [5, 1], [5, 2], [5, 3], [5, 4], [1, 2], [2, 3], [3, 4], [4, 1],
  ];
  const points: V3[] = [];
  const perEdge = Math.ceil(COUNT / edges.length);
  for (let i = 0; i < COUNT; i++) {
    const edge = edges[i % edges.length];
    const a = verts[edge[0]];
    const b = verts[edge[1]];
    const t = (Math.floor(i / edges.length) + 0.5) / perEdge;
    points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return points;
}

const SHAPES = [sphere, cube, torus, helix, ring, spiral, grid, octahedron];

/** Fixed camera: a slight yaw and pitch so the shape reads as 3D. */
const YAW = 0.6;
const PITCH = -0.34;

export default function AgentDot({
  shape,
  colour,
  size = 22,
  active = false,
}: {
  shape: number;
  colour: string;
  size?: number;
  /** Working agents turn; a stopped one is grey and still. */
  active?: boolean;
}) {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!active) {
      setPhase(0);
      return;
    }
    let frame = 0;
    let start = 0;
    const loop = (now: number) => {
      if (!start) start = now;
      setPhase((now - start) / 1000);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const points = useMemo(() => {
    const build = SHAPES[Math.abs(shape) % SHAPES.length] ?? sphere;
    const raw = build();
    const yaw = YAW + phase * 0.55;
    const pitch = PITCH + Math.sin(phase * 0.7) * 0.12;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    return raw.map(([x, y, z]) => {
      const rx = x * cosY + z * sinY;
      const rz = -x * sinY + z * cosY;
      const ry = y * cosP - rz * sinP;
      const depth = rz * cosP + y * sinP;
      return { x: rx, y: ry, depth };
    });
  }, [shape, phase]);

  return (
    <svg className="agent-dot" width={size} height={size} viewBox="-2.2 -2.2 4.4 4.4" aria-hidden="true">
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={0.13 + (p.depth + 1.4) * 0.045}
          fill={colour}
          opacity={active ? 0.5 + (p.depth + 1.4) * 0.26 : 0.32 + (p.depth + 1.4) * 0.18}
        />
      ))}
    </svg>
  );
}
