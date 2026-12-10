#!/usr/bin/env python3
"""Generate Dot mark state-animation frames as SVG.

The rainbow is fixed in space. Only a mask (an arc segment) rotates, so the
ring appears to sweep through colours that never move.

Timeline (seconds):
  0.0 - 2.4  listening      ring + thin inner arc rotate slowly, arc breathes
  2.4 - 5.6  brainstorming  near-full ring orbits the dot
  5.6 - 9.0  working        ring rotates slowly, dot pulses with a halo
"""
import math
import os
import sys

W = H = 240
CX = CY = 120
RING_R = 52
CIRC = 2 * math.pi * RING_R          # 326.7
ARC68 = CIRC * 0.68                   # 222.2
FPS = 30
DUR = 9.0
OUT = sys.argv[1] if len(sys.argv) > 1 else "frames"

INK = "#131316"
EMBER = "#FF5B2E"
RAINBOW = ["#FFB59E", "#FFE2A0", "#B7F0C8", "#A6E8FF", "#C3B8FF", "#FFB59E"]


def ease(x):
    return x * x * (3 - 2 * x)


def phase(t):
    if t < 2.4:
        return "listening", t / 2.4
    if t < 5.6:
        return "brainstorming", (t - 2.4) / 3.2
    return "working", (t - 5.6) / 3.4


def defs(masks):
    stops = "\n".join(
        f'      <stop offset="{i*20}%" stop-color="{c}"/>'
        for i, c in enumerate(RAINBOW)
    )
    mask_svg = "\n".join(masks)
    return f"""  <defs>
    <linearGradient id="rainbow" gradientUnits="userSpaceOnUse" x1="68" y1="68" x2="172" y2="172">
{stops}
    </linearGradient>
    <radialGradient id="halo">
      <stop offset="0%" stop-color="{EMBER}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="{EMBER}" stop-opacity="0"/>
    </radialGradient>
{mask_svg}
  </defs>"""


def rainbow_arc(mid, r, width, frac, rot, opacity=1.0):
    """A static rainbow ring plus a rotating mask. Returns (mask_def, draw)."""
    c = 2 * math.pi * r
    dash = max(0.0, min(c, c * frac))
    gap = c - dash
    mask = f"""    <mask id="{mid}" maskUnits="userSpaceOnUse" x="0" y="0" width="{W}" height="{H}">
      <circle cx="{CX}" cy="{CY}" r="{r}" fill="none" stroke="#fff" stroke-width="{width}"
              stroke-linecap="round" stroke-dasharray="{dash:.3f} {gap:.3f}"
              transform="rotate({rot:.3f} {CX} {CY})"/>
    </mask>"""
    op = f' opacity="{opacity:.3f}"' if opacity < 1 else ""
    draw = (f'  <circle cx="{CX}" cy="{CY}" r="{r}" fill="none" stroke="url(#rainbow)" '
            f'stroke-width="{width}" stroke-linecap="round" mask="url(#{mid})"{op}/>')
    return mask, draw


def frame(t):
    state, p = phase(t)
    masks, body = [], []

    if state == "listening":
        ring_rot = -90 + 55 * t                       # slow continuous sweep
        m, d = rainbow_arc("ring", RING_R, 16, 0.68, ring_rot)
        masks.append(m); body.append(d)
        breath = 3 + 4 * abs(math.sin(2 * math.pi * 1.1 * t))
        inner_rot = -90 - 130 * t
        m, d = rainbow_arc("inner", 38, breath, 0.73, inner_rot)
        masks.append(m); body.append(d)
        dot_r, dot_fill = 18, INK
    elif state == "brainstorming":
        rot = -90 + 360 * 2 * ease(p)                 # two full orbits
        m, d = rainbow_arc("ring", RING_R, 16, 0.94, rot)
        masks.append(m); body.append(d)
        dot_r, dot_fill = 18, INK
    else:  # working
        pulse = abs(math.sin(2 * math.pi * 0.87 * t))
        body.append(
            f'  <circle cx="{CX}" cy="{CY}" r="{24 + 34*pulse:.2f}" fill="url(#halo)" '
            f'opacity="{0.9*(1-pulse):.3f}"/>'
        )
        rot = -90 + 40 * t                            # slow continuous sweep
        m, d = rainbow_arc("ring", RING_R, 16, 0.68, rot)
        masks.append(m); body.append(d)
        dot_r, dot_fill = 18 + 6 * pulse, EMBER

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">',
        defs(masks),
        *body,
        f'  <circle cx="{CX}" cy="{CY}" r="{dot_r:.2f}" fill="{dot_fill}"/>',
        "</svg>",
    ]
    return "\n".join(parts)


def main():
    os.makedirs(OUT, exist_ok=True)
    n = int(DUR * FPS)
    for i in range(n):
        with open(os.path.join(OUT, f"f{i:04d}.svg"), "w") as fh:
            fh.write(frame(i / FPS))
    print(f"wrote {n} frames to {OUT}")


if __name__ == "__main__":
    main()
