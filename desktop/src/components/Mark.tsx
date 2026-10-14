import { useId } from "react";

/** The ptype mark — the rainbow flame with Pip's eyes. Straight from the site. */
export default function Mark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const grad = `rainbow-${id}`;
  const mask = `eyes-${id}`;
  return (
    <svg className={className} viewBox="0 0 240 240" aria-hidden="true">
      <defs>
        <linearGradient id={grad} gradientUnits="userSpaceOnUse" x1="70" y1="205" x2="170" y2="45">
          <stop offset="0%" stopColor="#FFB59E" />
          <stop offset="22%" stopColor="#FFE2A0" />
          <stop offset="44%" stopColor="#B7F0C8" />
          <stop offset="66%" stopColor="#A6E8FF" />
          <stop offset="88%" stopColor="#C3B8FF" />
          <stop offset="100%" stopColor="#FFB59E" />
        </linearGradient>
        <mask id={mask}>
          <rect width="240" height="240" fill="#fff" />
          <rect x="106" y="146" width="11" height="32" rx="5.5" fill="#000" />
          <rect x="123" y="146" width="11" height="32" rx="5.5" fill="#000" />
        </mask>
      </defs>
      <path
        d="M120 38 C128 72 152 84 164 110 C177 138 173 174 148 195 C135 206 105 206 92 195 C67 174 63 138 76 110 C88 84 112 72 120 38 Z"
        fill={`url(#${grad})`}
        mask={`url(#${mask})`}
      />
    </svg>
  );
}
