import { useId } from "react";

const TILES = [
  ["graphite", "graphite", "paper"],
  ["graphite", "rainbow", "paper"],
  ["graphite", "paper", "paper"],
];

const GRAPHITE = [
  ["0%", "#E4E4E4"],
  ["28%", "#B6B6B6"],
  ["55%", "#6B6B6B"],
  ["78%", "#333333"],
  ["100%", "#1B1B1B"],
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

/** Motif: graphite mosaic with a single Pip-rainbow tile. */
export default function MotifMark({ size = 24, className }: { size?: number; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const clip = `motif-clip-${uid}`;
  const graphite = `motif-graphite-${uid}`;
  const rainbow = `motif-rainbow-${uid}`;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <rect x="5" y="5" width="70" height="70" rx="16" />
        </clipPath>
        <linearGradient
          id={graphite}
          gradientUnits="userSpaceOnUse"
          x1="40"
          y1="5"
          x2="40"
          y2="75"
        >
          {GRAPHITE.map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient id={rainbow} x1="0" y1="1" x2="1" y2="0">
          {RAINBOW.map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect x="5" y="5" width="70" height="70" fill="#141416" />
        {TILES.map((row, r) =>
          row.map((tile, c) => (
            <rect
              key={`${r}-${c}`}
              x={5 + c * (TILE + GAP)}
              y={5 + r * (TILE + GAP)}
              width={TILE}
              height={TILE}
              fill={
                tile === "graphite"
                  ? `url(#${graphite})`
                  : tile === "rainbow"
                    ? `url(#${rainbow})`
                    : "#FFFFFF"
              }
            />
          )),
        )}
      </g>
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
    </svg>
  );
}
