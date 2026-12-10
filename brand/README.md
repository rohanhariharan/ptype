# Dot — Brand

The mark is the logo. There is no wordmark.

## The mark

A **68% rainbow progress ring** with a **dot** at its center — the seed of a
project. There is no enclosing container. The mark is not a static logo: it is a
**live state indicator**. Its states are the product.

## States

| File | State | Visual |
| --- | --- | --- |
| `mark.svg` | **Idle** | 68% rainbow arc · ink dot |
| `mark-listening.svg` | **Listening** | Rainbow ring · thin inner rainbow arc breathes |
| `mark-brainstorming.svg` | **Brainstorming** | Rainbow arc opens and orbits the dot |
| `mark-working.svg` | **Working** | Rainbow ring · dot pulses ember with a halo |
| `mark-animated.svg` | **All states** | One SVG: orbit, pulse, and breathing arc animate continuously |
| `favicon.svg` | App icon | Ember dot (ring dropped below 24 px) |

In production, the same mark component swaps states from firmware/app state —
don't ship `mark-animated.svg`; drive the individual states.

## Motion rule

**The rainbow is still; the ring rotates.** The colours are a static gradient
fixed in space. Motion comes from a rotating **mask** that reveals an arc of that
fixed gradient — so the ring appears to sweep while the colours stay put.

Do not animate the gradient itself (`gradientTransform`) or rotate the stroked
circle. Always: static `stroke="url(#rainbow)"` + rotating `mask`.

## Palette

| Name | Value | Use |
| --- | --- | --- |
| Ink | `#131316` | Dot |
| Ember | `#FF5B2E` | Working-state dot + halo, small-size icon |
| Paper | `#F6F4EF` | Light backgrounds |

The progress ring is a light rainbow ramp in every state, in order:
`#FFB59E · #FFE2A0 · #B7F0C8 · #A6E8FF · #C3B8FF`.
Keep it desaturated — it should read as "alive and soft," never a pride-flag or a
loading spinner cliché.

## Geometry (240×240 canvas)

- Ring radius: 52, centered at 120,120
- Arc: 68% of a circle — `dasharray="222.2 104.5"`, rotated −90°
- Dot: r=18 (working: r=21, ember)
- Listening arc: thin (3–7), radius 38
- No enclosing container.

## Rules

- **Mark only.** No wordmark, no "Dot" text lockup.
- No enclosing square, tile, or container of any kind.
- Clear space: the ring's stroke width on every side.
- Minimum size: **16 px** (use `favicon.svg` below 24 px — it drops the ring).
- Do not add shadows or 3D. It stays flat and monoline.
- The rainbow ring is constant across states; only its motion changes.
