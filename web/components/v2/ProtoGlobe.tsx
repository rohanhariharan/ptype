"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The proto Engine mark in WebGL: five spheres drawn as latitude/longitude
 * grids that merge as metaballs. The lines are generated in the fragment
 * shader, so they flow through each other where the bodies overlap instead of
 * crossing as separate outlines.
 *
 * No fill inside the shape — lines and one rim only.
 *
 * Falls back to the static SVG when WebGL is unavailable or the reader prefers
 * reduced motion.
 */
const BLOBS = [
  { cx: 113, cy: 59.7, r: 21.5 },
  { cx: 144, cy: 129, r: 43 },
  { cx: 180, cy: 94, r: 25 },
  { cx: 62.7, cy: 136, r: 22.5 },
  { cx: 133, cy: 211, r: 24.5 },
];

const DRIFT_MS = 5200;
const SETTLE_MS = 2600;
const easeOut = (p: number) => 1 - Math.pow(1 - p, 4);

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2  uRes;
uniform vec2  uC[5];
uniform float uR[5];

float edgeOf(float q) { return 1.0 / (q * q * 4.0 + 0.35); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float best = 0.0;
  float lineNum = 0.0;
  float lineDen = 0.0;

  for (int i = 0; i < 5; i++) {
    vec2 d = (p - uC[i]) / uR[i];
    float q = length(d);
    float w = 1.0 / (q * q * 3.0 + 0.45);
    best = max(best, w);

    float y = clamp(d.y, -0.995, 0.995);
    float denom = sqrt(max(0.0004, 1.0 - y * y));
    float x = d.x / denom;

    // parallels and meridians, evenly spaced in the sphere's own coordinates
    float par = abs(fract(y * 2.5 + 0.5) - 0.5);
    float mer = min(abs(abs(x) - 0.36), abs(abs(x) - 0.72));
    float l = min(par * denom, mer * denom);

    lineNum += w * l;
    lineDen += w;
  }

  float line = lineNum / max(lineDen, 1e-4);

  // the metaball surface: the field crosses this value at each sphere's edge
  float surface = 1.0 / (1.0 * 1.0 * 3.0 + 0.45);
  float inside = smoothstep(surface * 0.90, surface * 1.05, best);
  float rim = 1.0 - smoothstep(0.0, surface * 0.16, abs(best - surface));

  // thicker lines: a wider band around each grid coordinate
  float ink = 1.0 - smoothstep(0.055, 0.085, line);

  float a = max(inside * ink, rim * 0.9);
  gl_FragColor = vec4(1.0, 1.0, 1.0, a);
}
`;

export default function ProtoGlobe({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFallback(true);
      return;
    }

    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) {
      setFallback(true);
      return;
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error("proto mark shader:", gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) {
      setFallback(true);
      return;
    }

    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error("proto mark link:", gl.getProgramInfoLog(prog));
      setFallback(true);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "uRes");
    const uC = gl.getUniformLocation(prog, "uC");
    const uR = gl.getUniformLocation(prog, "uR");

    const centres = new Float32Array(10);
    const radii = new Float32Array(5);

    let width = 0;
    let height = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = Math.max(1, Math.round(rect.width * dpr));
      height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.uniform2f(uRes, width, height);
    };

    const scale = () => width / 258;

    const draw = (blobs: { x: number; y: number; r: number }[]) => {
      blobs.forEach((b, i) => {
        centres[i * 2] = b.x * scale();
        centres[i * 2 + 1] = b.y * scale();
        radii[i] = b.r * scale();
      });
      gl.uniform2fv(uC, centres);
      gl.uniform1fv(uR, radii);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const at = (i: number, t: number) => {
      const b = BLOBS[i];
      const phase = i * 1.7 + 0.4;
      const speed = 0.34 + i * 0.055;
      const amp = 6 + i * 1.5;
      return {
        x: b.cx + Math.sin(t * speed + phase) * amp * 1.15,
        y: b.cy + Math.cos(t * speed * 0.82 + phase * 1.6) * amp,
        r: b.r * (1 + 0.13 * Math.sin(t * speed * 0.7 + phase * 2.1)),
      };
    };

    const rest = BLOBS.map((b) => ({ x: b.cx, y: b.cy, r: b.r }));

    let raf = 0;
    let start = 0;
    let frozen: { x: number; y: number; r: number }[] | null = null;
    let observer: IntersectionObserver | null = null;

    const frame = (now: number) => {
      if (!start) start = now;
      const t = now - start;
      resize();

      if (t < DRIFT_MS) {
        draw(BLOBS.map((_, i) => at(i, t / 1000)));
        raf = requestAnimationFrame(frame);
        return;
      }

      if (!frozen) frozen = BLOBS.map((_, i) => at(i, DRIFT_MS / 1000));
      const raw = Math.min(1, (t - DRIFT_MS) / SETTLE_MS);
      draw(
        frozen.map((from, i) => {
          const p = Math.min(1, Math.max(0, (raw - i * 0.05) / (1 - 4 * 0.05)));
          const e = easeOut(p);
          const b = rest[i];
          return {
            x: from.x + (b.x - from.x) * e,
            y: from.y + (b.y - from.y) * e,
            r: from.r + (b.r - from.r) * e,
          };
        }),
      );

      if (raw >= 1) {
        draw(rest);
        return;
      }
      raf = requestAnimationFrame(frame);
    };

    const onResize = () => {
      resize();
      draw(rest);
    };

    observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer?.disconnect();
        observer = null;
        raf = requestAnimationFrame(frame);
      },
      { threshold: 0.6 },
    );
    observer.observe(canvas);
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, []);

  if (fallback) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={className} src="/brand/proto-agent.svg" alt="proto Engine" />;
  }

  return <canvas ref={canvasRef} className={className} aria-label="proto Engine" role="img" />;
}
