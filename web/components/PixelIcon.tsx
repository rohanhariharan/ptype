/**
 * Pixel glyphs for the jobs page. Twelve by twelve masks, drawn one rect per
 * lit cell and scaled with crisp edges, so every icon keeps the site's grid.
 */

const MASKS = {
  research: [
    "............",
    "....####....",
    "....####....",
    "...######...",
    "...######...",
    "..########..",
    "..##....##..",
    "..#......#..",
    "..#.####.#..",
    "..#.####.#..",
    "..########..",
    "............",
  ],
  technical: [
    "............",
    "...######...",
    "..#......#..",
    "###.####.###",
    "..#.####.#..",
    "..#.####.#..",
    "..#.####.#..",
    "###.####.###",
    "..#......#..",
    "...######...",
    "............",
    "............",
  ],
  design: [
    "............",
    "..########..",
    "..########..",
    "..###..###..",
    "..###..###..",
    "...##..##...",
    "...##..##...",
    "....####....",
    "....####....",
    ".....##.....",
    ".....##.....",
    "............",
  ],
  financial: [
    "............",
    ".........##.",
    ".........##.",
    ".........##.",
    "......##.##.",
    "......##.##.",
    "..##..##.##.",
    "..##..##.##.",
    "..##..##.##.",
    "..##..##.##.",
    "............",
    "............",
  ],
} as const;

export type PixelKind = keyof typeof MASKS;

export function PixelIcon({
  kind,
  size = 24,
  className,
}: {
  kind: PixelKind;
  size?: number;
  className?: string;
}) {
  const mask = MASKS[kind];
  return (
    <svg
      viewBox="0 0 12 12"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {mask.map((row, y) =>
        [...row].map((cell, x) =>
          cell === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null,
        ),
      )}
    </svg>
  );
}
