import type { ReactNode } from "react";

/** A stable, per-project mark. The hash picks both a glyph and a colour, so a
 *  project looks the same everywhere without storing another column. */
const GLYPHS: ReactNode[] = [
  <path key="diamond" d="M12 3l9 9-9 9-9-9z" />,
  <circle key="circle" cx="12" cy="12" r="8" />,
  <path key="triangle" d="M12 4l8 16H4z" />,
  <rect key="square" x="4" y="4" width="16" height="16" rx="2" />,
  <path key="star" d="M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6L3.2 9.4l6.1-.9z" />,
  <path key="hex" d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z" />,
  <path key="bolt" d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  <g key="ring">
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="3" />
  </g>,
  <path key="grid" d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  <g key="orbit">
    <circle cx="12" cy="12" r="3" />
    <ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(35 12 12)" />
  </g>,
  <g key="leaf">
    <path d="M20 4C10 4 4 10 4 20c10 0 16-6 16-16z" />
    <path d="M4 20L20 4" />
  </g>,
  <g key="arc">
    <path d="M4 20a8 8 0 0 1 16 0" />
    <path d="M8 20a4 4 0 0 1 8 0" />
  </g>,
];

const COLORS = ["#f36f4d", "#6d9ee8", "#93b979", "#f2c94c", "#d18fd8", "#5fc7c0", "#e29a5a", "#b9a7ff"];

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export default function ProjectIcon({
  seed,
  size = 16,
  className,
}: {
  seed: string;
  size?: number;
  className?: string;
}) {
  const h = hash(seed || "project");
  const glyph = GLYPHS[h % GLYPHS.length];
  const color = COLORS[(h >>> 8) % COLORS.length];
  return (
    <span
      className={`project-icon${className ? ` ${className}` : ""}`}
      style={{ color, width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {glyph}
      </svg>
    </span>
  );
}
