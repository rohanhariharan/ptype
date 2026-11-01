import { useId } from "react";

const TILES = [
  ["paper", "paper", "paper"],
  ["paper", "centre", "paper"],
  ["paper", "paper", "paper"],
];

const RAINBOW = [
  ["0%", "#FFB59E"],
  ["25%", "#FFE2A0"],
  ["50%", "#B7F0C8"],
  ["75%", "#A6E8FF"],
  ["100%", "#C3B8FF"],
];

const GAP = 1.65;
const TILE = (70 - GAP * 2) / 3;

/**
 * The Motif mark: nine tiles in a three by three grid. On its own plate it is
 * the app icon, with the centre in Pip's rainbow. Dropped onto an existing
 * surface (the tab bar) it draws the tiles only, and the lit centre can take
 * the one accent instead of the gradient.
 */
export default function MotifMark({
  size = 24,
  className,
  plate = true,
  accent = false,
}: {
  size?: number;
  className?: string;
  plate?: boolean;
  accent?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const clip = `motif-clip-${uid}`;
  const rainbow = `motif-rainbow-${uid}`;
  const tone = plate ? "#FFFFFF" : "currentColor";
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <rect x="5" y="5" width="70" height="70" rx="16" />
        </clipPath>
        <linearGradient id={rainbow} x1="0" y1="1" x2="1" y2="0">
          {RAINBOW.map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        {plate ? <rect x="5" y="5" width="70" height="70" fill="#1B1C1F" /> : null}
        {TILES.map((row, r) =>
          row.map((tile, c) => {
            const centre = tile === "centre";
            return (
              <rect
                key={`${r}-${c}`}
                className={!centre && plate ? "motif-tile" : undefined}
                x={5 + c * (TILE + GAP)}
                y={5 + r * (TILE + GAP)}
                width={TILE}
                height={TILE}
                rx={TILE * 0.22}
                fill={centre ? undefined : tone}
                style={centre ? { fill: accent ? "var(--ember)" : `url(#${rainbow})` } : undefined}
              />
            );
          }),
        )}
      </g>
      {plate ? (
        <rect
          x="5"
          y="5"
          width="70"
          height="70"
          rx="16"
          fill="none"
          stroke="currentColor"
          strokeOpacity=".16"
          strokeWidth=".8"
        />
      ) : null}
    </svg>
  );
}
