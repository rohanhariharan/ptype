import { useId } from "react";

const COLORS = [
  ["#EA8C55", "#EA8C55", "#FFFFFF"],
  ["#EA8C55", "#A9D4E2", "#FFFFFF"],
  ["#EA8C55", "#FFFFFF", "#FFFFFF"],
];

const GAP = 1.65;
const TILE = (70 - GAP * 2) / 3;

/** Motif: orange-to-white mosaic spanning a rounded square. */
export default function MotifMark({ size = 24, className }: { size?: number; className?: string }) {
  const clip = `motif-clip-${useId().replace(/:/g, "")}`;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <rect x="5" y="5" width="70" height="70" rx="16" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect x="5" y="5" width="70" height="70" fill="#141416" />
        {COLORS.map((row, r) =>
          row.map((color, c) => (
            <rect
              key={`${r}-${c}`}
              x={5 + c * (TILE + GAP)}
              y={5 + r * (TILE + GAP)}
              width={TILE}
              height={TILE}
              fill={color}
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
