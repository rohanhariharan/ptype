# Vendored art — ascii-magic-art

`desktop/src/art/` holds unmodified source from **ascii-magic-art v1.1.0**
(https://www.ascii-magic.com/ascii), MIT licensed — see `LICENSE`.

- `lib/kit.js` — the piece toolkit (`Grid`, `rng`, `fbm`, `noise2`, …).
- `pieces/fuji-dawn-lake.js`, `pieces/summit-cloud-sea.js`,
  `pieces/ripple-pond.js`, `pieces/spiral-galaxy.js`, `pieces/black-hole.js`,
  `pieces/metaballs.js`, `pieces/double-helix.js` — MIT scenes.

Only the animation is used: each piece's `create()` returns `(t) => frame`, and
Typecode renders the frame's characters through its own dot matrix. The pieces'
own palettes are ignored; the art is drawn in the theme's ink.

Nothing here is fetched at runtime — the app stays offline.

- `pieces/starry-ridge.js` — a halftone rendering of a photograph by Vincentiu
  Solomon, published on Unsplash. Upstream marks it as **Unsplash license**, not
  MIT: free to use and modify, but not to resell unaltered. Included here as a
  background only.
