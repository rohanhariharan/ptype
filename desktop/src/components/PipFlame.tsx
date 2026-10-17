import { useId } from "react";
import { paletteOf } from "../lib/palettes";

/** A single flame tinted with one of the pip palettes — the avatar for a pip. */
export default function PipFlame({
  color,
  className,
  animate = true,
}: {
  color: string;
  className?: string;
  animate?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const grad = `pf-${id}`;
  const mask = `pfe-${id}`;
  const stops = paletteOf(color);
  return (
    <svg className={className ?? "pip-svg"} viewBox="0 0 240 250" aria-hidden="true">
      <defs>
        <linearGradient id={grad} gradientUnits="userSpaceOnUse" x1="120" y1="206" x2="120" y2="42">
          {stops.map((c, i) => (
            <stop className="pip-stop" key={i} offset={`${(i / (stops.length - 1)) * 100}%`} stopColor={c} />
          ))}
        </linearGradient>
        <mask id={mask}>
          <rect width="240" height="250" fill="#fff" />
          <rect x="106" y="146" width="11" height="32" rx="5.5" fill="#000" />
          <rect x="123" y="146" width="11" height="32" rx="5.5" fill="#000" />
        </mask>
      </defs>
      <g className={animate ? "pip-bob" : undefined}>
        <path
          className="pip-edge"
          d="M120 38 C128 72 152 84 164 110 C177 138 173 174 148 195 C135 206 105 206 92 195 C67 174 63 138 76 110 C88 84 112 72 120 38 Z"
          fill={`url(#${grad})`}
          mask={`url(#${mask})`}
          strokeWidth="6"
          strokeLinejoin="round"
          paintOrder="stroke"
        />
      </g>
    </svg>
  );
}
