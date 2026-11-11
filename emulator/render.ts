import { PIP_PALETTES, RAINBOW, SCREEN } from '../os';
import type { ActionKind, EyeStyle, Frame, MarkState, Op, PipAppearance } from '../os';

const INK = '#131316';

export function renderFrame(ctx: CanvasRenderingContext2D, frame: Frame, t: number) {
  for (const op of frame.ops) drawOp(ctx, op, frame.appearance, t);
}

function drawOp(ctx: CanvasRenderingContext2D, op: Op, appearance: PipAppearance, t: number) {
  switch (op.op) {
    case 'clear':
      ctx.fillStyle = op.color;
      ctx.fillRect(0, 0, SCREEN, SCREEN);
      break;
    case 'rect':
      ctx.fillStyle = op.color;
      if (op.r) roundRect(ctx, op.x, op.y, op.w, op.h, op.r), ctx.fill();
      else ctx.fillRect(op.x, op.y, op.w, op.h);
      break;
    case 'circle':
      ctx.fillStyle = op.color;
      ctx.beginPath();
      ctx.arc(op.cx, op.cy, op.r, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'arc':
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(op.cx, op.cy, op.r, op.start, op.end);
      ctx.stroke();
      break;
    case 'line':
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(op.x1, op.y1);
      ctx.lineTo(op.x2, op.y2);
      ctx.stroke();
      break;
    case 'text':
      ctx.fillStyle = op.color;
      ctx.font = `${op.weight ?? 400} ${op.size}px -apple-system, system-ui, sans-serif`;
      ctx.textAlign = op.align ?? 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(op.text, op.x, op.y);
      break;
    case 'mark':
      drawMark(ctx, op.cx, op.cy, op.r, op.state, op.progress, t, appearance, op.enter ?? 1);
      break;
    case 'progress':
      drawProgress(ctx, op.cx, op.cy, op.r, op.w, op.value);
      break;
    case 'pip':
      drawPip(ctx, op.cx, op.cy, op.size, op.state, t, appearance, op.enter ?? 1);
      break;
    case 'eyes':
      paintEyes(ctx, op.style, op.cx, op.cy - op.h / 2, op.h);
      break;
    case 'icon':
      drawIcon(ctx, op.cx, op.cy, op.r, op.kind, op.active ?? false);
      break;
  }
}

const ICON_TINT: Record<ActionKind, string> = {
  read: 'rgba(166,232,255,0.55)',
  write: 'rgba(195,184,255,0.55)',
  shell: 'rgba(255,226,160,0.7)',
  test: 'rgba(183,240,200,0.7)',
  ui: 'rgba(183,240,200,0.7)',
  search: 'rgba(255,181,158,0.55)',
  net: 'rgba(195,184,255,0.45)',
  think: 'rgba(255,226,160,0.55)',
  voice: 'rgba(183,240,200,0.55)',
};

/** A little circular badge with a glyph for the action Pip took. */
function drawIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, kind: ActionKind, active: boolean) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = active ? RAINBOW[2] : ICON_TINT[kind] ?? 'rgba(255,255,255,1)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(19,19,22,0.12)';
  ctx.stroke();

  const s = r * 0.5;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.5, r * 0.13);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (kind) {
    case 'read':
      roundRect(ctx, cx - s * 0.62, cy - s, s * 1.24, s * 2, s * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.32, cy - s * 0.28);
      ctx.lineTo(cx + s * 0.32, cy - s * 0.28);
      ctx.moveTo(cx - s * 0.32, cy + s * 0.18);
      ctx.lineTo(cx + s * 0.32, cy + s * 0.18);
      ctx.stroke();
      break;
    case 'write':
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.3, cy - s * 0.4);
      ctx.lineTo(cx - s * 0.78, cy);
      ctx.lineTo(cx - s * 0.3, cy + s * 0.4);
      ctx.moveTo(cx + s * 0.3, cy - s * 0.4);
      ctx.lineTo(cx + s * 0.78, cy);
      ctx.lineTo(cx + s * 0.3, cy + s * 0.4);
      ctx.stroke();
      break;
    case 'shell':
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.75, cy - s * 0.4);
      ctx.lineTo(cx - s * 0.15, cy);
      ctx.lineTo(cx - s * 0.75, cy + s * 0.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + s * 0.05, cy + s * 0.45);
      ctx.lineTo(cx + s * 0.75, cy + s * 0.45);
      ctx.stroke();
      break;
    case 'test':
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.72, cy);
      ctx.lineTo(cx - s * 0.15, cy + s * 0.52);
      ctx.lineTo(cx + s * 0.78, cy - s * 0.5);
      ctx.stroke();
      break;
    case 'search':
      ctx.beginPath();
      ctx.arc(cx - s * 0.18, cy - s * 0.18, s * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + s * 0.25, cy + s * 0.25);
      ctx.lineTo(cx + s * 0.72, cy + s * 0.72);
      ctx.stroke();
      break;
    case 'net':
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.82, cy);
      ctx.lineTo(cx + s * 0.82, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.36, s * 0.82, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'voice':
      roundRect(ctx, cx - s * 0.32, cy - s * 0.9, s * 0.64, s * 1.1, s * 0.32);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy + s * 0.2);
      ctx.lineTo(cx, cy + s * 0.7);
      ctx.moveTo(cx - s * 0.42, cy + s * 0.72);
      ctx.lineTo(cx + s * 0.42, cy + s * 0.72);
      ctx.stroke();
      break;
    case 'think':
    default:
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.85);
      ctx.lineTo(cx, cy + s * 0.85);
      ctx.moveTo(cx - s * 0.85, cy);
      ctx.lineTo(cx + s * 0.85, cy);
      ctx.moveTo(cx - s * 0.48, cy - s * 0.48);
      ctx.lineTo(cx + s * 0.48, cy + s * 0.48);
      ctx.moveTo(cx - s * 0.48, cy + s * 0.48);
      ctx.lineTo(cx + s * 0.48, cy - s * 0.48);
      ctx.stroke();
      break;
  }
}

function addRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  addRoundRect(ctx, x, y, w, h, r);
}

/** The brand mark: a rainbow progress ring with Pip at the centre. */
function drawMark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  state: MarkState,
  progress: number,
  t: number,
  appearance: PipAppearance,
  enter: number,
) {
  const width = Math.max(12, r * 0.14);
  const frac = Math.max(0.02, Math.min(1, progress));

  let start = -Math.PI / 2;
  let opacity = 1;
  let sweep = 1;

  if (state === 'listening') {
    start = -Math.PI / 2 + t * 0.6;
  } else if (state === 'brainstorming') {
    start = -Math.PI / 2 + t * 2.4;
    sweep = 0.94;
  } else if (state === 'working') {
    start = -Math.PI / 2 + t * 0.4;
    opacity = 0.85 + 0.15 * Math.abs(Math.sin(t * 2.7));
  }

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = conic(ctx, cx, cy, start);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, start + Math.PI * 2 * frac * sweep);
  ctx.stroke();

  ctx.globalAlpha = 0.18;
  ctx.lineWidth = width * 0.5;
  ctx.strokeStyle = RAINBOW[4];
  ctx.beginPath();
  ctx.arc(cx, cy, r, start + Math.PI * 2 * frac * sweep, start + Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  if (state === 'working') {
    const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 0.95);
    g.addColorStop(0, 'rgba(255,91,46,0.28)');
    g.addColorStop(1, 'rgba(255,91,46,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.95, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPip(ctx, cx, cy + r * 0.02, r * 1.45, state, t, appearance, enter);
}

/** A small rainbow progress ring for the home-screen tiles (no Pip). */
function drawProgress(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, w: number, value: number) {
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(19,19,22,0.12)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  const start = -Math.PI / 2;
  ctx.strokeStyle = conic(ctx, cx, cy, start);
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, start + Math.PI * 2 * Math.max(0.001, Math.min(1, value)));
  ctx.stroke();
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function drawPip(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  state: MarkState,
  t: number,
  appearance: PipAppearance,
  enter = 1,
) {
  const s = size / 240;
  const ramp = PIP_PALETTES[appearance.palette] ?? RAINBOW;

  if (state === 'listening') drawRipples(ctx, cx, cy, size, t);
  if (state === 'brainstorming') drawSparks(ctx, cx, cy, size, t, ramp);

  const bob = Math.sin(t * 1.6) * 2.5;
  const wob = Math.sin(t * 7) * 1.2 + Math.sin(t * 11.3) * 0.6;
  const e = Math.min(enter / 0.55, 1);
  const pop = 1 + (easeOutBack(e) - 1) * (state === 'working' ? 0.9 : 0.45);
  const breathe = 1 + 0.02 * Math.sin(t * 2.2);
  const effort = state === 'working' ? Math.abs(Math.sin(t * 5)) * 3 : 0;

  ctx.save();
  ctx.translate(cx + wob, cy + bob);
  ctx.scale(s * pop, s * pop * breathe);
  ctx.translate(-120, -128);

  const body = new Path2D(
    'M120 38 C128 72 152 84 164 110 C177 138 173 174 148 195 C135 206 105 206 92 195 C67 174 63 138 76 110 C88 84 112 72 120 38 Z',
  );
  const core = new Path2D(
    'M120 92 C126 112 140 122 147 140 C154 160 151 182 138 192 C130 199 110 199 102 192 C89 182 86 160 93 140 C100 122 114 112 120 92 Z',
  );

  const flame = ctx.createLinearGradient(70, 205, 170, 45);
  ramp.forEach((c, i) => flame.addColorStop(i / (ramp.length - 1), c));

  ctx.save();
  ctx.scale(1, 1 + effort / 400);
  ctx.fillStyle = flame;
  ctx.fill(body);
  ctx.restore();

  const flicker = 0.86 + 0.14 * Math.abs(Math.sin(t * 6.5));
  const coreGrad = ctx.createLinearGradient(120, 92, 120, 198);
  coreGrad.addColorStop(0, ramp[1]);
  coreGrad.addColorStop(1, ramp[ramp.length - 1]);
  ctx.globalAlpha = flicker * 0.9;
  ctx.fillStyle = coreGrad;
  ctx.fill(core);
  ctx.globalAlpha = 1;

  const armY = state === 'listening' ? 150 : state === 'brainstorming' ? 156 : 166;
  const armDy = state === 'listening' ? -22 : state === 'brainstorming' ? 0 : -8;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(82, armY);
  ctx.lineTo(60, armY + armDy);
  ctx.moveTo(158, armY);
  ctx.lineTo(180, armY + armDy);
  ctx.moveTo(106, 202);
  ctx.lineTo(106, 218);
  ctx.moveTo(134, 202);
  ctx.lineTo(134, 218);
  ctx.stroke();

  let eyeH = 32;
  let eyeY = 146;
  if (state === 'listening') {
    eyeH = 42;
    eyeY = 138;
  } else if (state === 'brainstorming') {
    eyeH = 34;
    eyeY = 136;
  } else if (state === 'working') {
    eyeH = 22;
    eyeY = 154;
  }
  const blinkPhase = t % 4.6;
  const blinking = blinkPhase > 4.32 && blinkPhase < 4.46;
  if (blinking) eyeH *= 0.12;

  paintEyes(ctx, appearance.eyes, 120, eyeY, eyeH);

  ctx.restore();

  if (state === 'working') drawSteam(ctx, cx, cy, size, t);
}

/** Eye pairs centred on cx at cyTop (of height h), scaled from a 32px base. */
function paintEyes(ctx: CanvasRenderingContext2D, style: EyeStyle, cx: number, cyTop: number, h: number) {
  const u = h / 32;
  const g = 8.5 * u;
  const lx = cx - g;
  const rx = cx + g;
  const midY = cyTop + h * 0.5;
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';

  const disc = (x: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, midY, Math.max(1.4, r), 0, Math.PI * 2);
    ctx.fill();
  };
  const pill = (x: number) => {
    ctx.beginPath();
    addRoundRect(ctx, x - 5.5 * u, cyTop, 11 * u, h, 5.5 * u);
    ctx.fill();
  };
  const closedArc = (x: number) => {
    ctx.lineWidth = 4 * u;
    ctx.beginPath();
    ctx.arc(x, cyTop + h * 0.78, 8 * u, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
  };

  switch (style) {
    case 'round':
      disc(lx, h * 0.24);
      disc(rx, h * 0.24);
      break;
    case 'dot':
      disc(lx, h * 0.15);
      disc(rx, h * 0.15);
      break;
    case 'wide':
      disc(lx, h * 0.34);
      disc(rx, h * 0.34);
      break;
    case 'sleepy':
      closedArc(lx);
      closedArc(rx);
      break;
    case 'wink':
      closedArc(lx);
      pill(rx);
      break;
    case 'happy': {
      ctx.lineWidth = 3.5 * u;
      for (const x of [lx, rx]) {
        ctx.beginPath();
        ctx.moveTo(x - 6 * u, cyTop + h * 0.72);
        ctx.lineTo(x, cyTop + h * 0.28);
        ctx.lineTo(x + 6 * u, cyTop + h * 0.72);
        ctx.stroke();
      }
      break;
    }
    case 'star': {
      ctx.lineWidth = 2.6 * u;
      const s = 10 * u;
      for (const x of [lx, rx]) {
        ctx.beginPath();
        ctx.moveTo(x, midY - s);
        ctx.lineTo(x, midY + s);
        ctx.moveTo(x - s, midY);
        ctx.lineTo(x + s, midY);
        ctx.moveTo(x - s * 0.6, midY - s * 0.6);
        ctx.lineTo(x + s * 0.6, midY + s * 0.6);
        ctx.moveTo(x - s * 0.6, midY + s * 0.6);
        ctx.lineTo(x + s * 0.6, midY - s * 0.6);
        ctx.stroke();
      }
      break;
    }
    case 'heart': {
      const r = 9 * u;
      for (const x of [lx, rx]) {
        ctx.beginPath();
        ctx.moveTo(x, midY + r * 0.85);
        ctx.bezierCurveTo(x - r * 1.35, midY - r * 0.25, x - r * 0.5, midY - r * 1.05, x, midY - r * 0.25);
        ctx.bezierCurveTo(x + r * 0.5, midY - r * 1.05, x + r * 1.35, midY - r * 0.25, x, midY + r * 0.85);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'angry':
      ctx.lineWidth = 3.8 * u;
      for (const [x, dir] of [
        [lx, 1],
        [rx, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(x - 6 * u * dir, cyTop + h * 0.3);
        ctx.lineTo(x + 6 * u * dir, cyTop + h * 0.72);
        ctx.stroke();
      }
      break;
    case 'pill':
    default:
      pill(lx);
      pill(rx);
      break;
  }
}

function drawRipples(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, t: number) {
  ctx.save();
  ctx.strokeStyle = RAINBOW[3];
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const p = (t * 1.4 + i / 3) % 1;
    const rr = size * 0.42 + p * size * 0.55;
    ctx.globalAlpha = (1 - p) * 0.4;
    ctx.beginPath();
    ctx.arc(cx, cy - size * 0.12, rr, -Math.PI * 0.86, -Math.PI * 0.14);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSparks(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, t: number, ramp: string[]) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = t * 2 + i * 2.09;
    const x = cx + Math.cos(a) * size * 0.52;
    const y = cy - size * 0.34 + Math.sin(a) * size * 0.2;
    const pulse = 0.6 + 0.4 * Math.abs(Math.sin(t * 4 + i));
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = ramp[i % ramp.length];
    ctx.lineWidth = 3;
    const r = 7 * pulse;
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x + r, y);
    ctx.moveTo(x, y - r);
    ctx.lineTo(x, y + r);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSteam(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, t: number) {
  ctx.save();
  ctx.fillStyle = INK;
  for (let i = 0; i < 2; i++) {
    const p = (t * 0.8 + i * 0.5) % 1;
    const x = cx + (i ? size * 0.16 : -size * 0.16);
    const y = cy - size * 0.46 - p * size * 0.3;
    ctx.globalAlpha = (1 - p) * 0.28;
    ctx.beginPath();
    ctx.arc(x, y, 4 + p * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function conic(ctx: CanvasRenderingContext2D, cx: number, cy: number, start: number): CanvasGradient {
  const anyCtx = ctx as CanvasRenderingContext2D & {
    createConicGradient?: (a: number, x: number, y: number) => CanvasGradient;
  };
  if (anyCtx.createConicGradient) {
    const g = anyCtx.createConicGradient(start, cx, cy);
    const n = RAINBOW.length;
    for (let i = 0; i <= n; i++) g.addColorStop(i / n, RAINBOW[i % n]);
    return g;
  }
  const g = ctx.createLinearGradient(cx - 52, cy - 52, cx + 52, cy + 52);
  RAINBOW.forEach((c, i) => g.addColorStop(i / (RAINBOW.length - 1), c));
  return g;
}
