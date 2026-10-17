import { useId } from "react";

/** Pip — the little rainbow fire. Waving arm + blink, from the brand mark. */
export default function Pip({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const flame = `flame-${id}`;
  const core = `core-${id}`;
  return (
    <svg className={className ?? "pip-svg"} viewBox="0 0 240 250" role="img" aria-label="Pip, the ptype mascot, waving">
      <defs>
        <linearGradient id={flame} gradientUnits="userSpaceOnUse" x1="70" y1="205" x2="170" y2="45">
          <stop className="pip-stop" offset="0%" stopColor="#FFB59E" />
          <stop className="pip-stop" offset="22%" stopColor="#FFE2A0" />
          <stop className="pip-stop" offset="44%" stopColor="#B7F0C8" />
          <stop className="pip-stop" offset="66%" stopColor="#A6E8FF" />
          <stop className="pip-stop" offset="88%" stopColor="#C3B8FF" />
          <stop className="pip-stop" offset="100%" stopColor="#FFB59E" />
        </linearGradient>
        <linearGradient id={core} gradientUnits="userSpaceOnUse" x1="120" y1="92" x2="120" y2="198">
          <stop className="pip-stop" offset="0%" stopColor="#FFE2A0" />
          <stop className="pip-stop" offset="55%" stopColor="#FFB59E" />
          <stop className="pip-stop" offset="100%" stopColor="#FF5B2E" />
        </linearGradient>
      </defs>

      <g className="pip-bob">
        {/* outline pass — same limbs, wider, so they read against dark chrome */}
        <g className="pip-outline" strokeWidth="19" strokeLinecap="round">
          <line x1="80" y1="166" x2="62" y2="158" />
          <line x1="106" y1="200" x2="106" y2="220" />
          <line x1="134" y1="200" x2="134" y2="220" />
        </g>
        <g className="pip-ink" stroke="#131316" strokeWidth="11" strokeLinecap="round">
          <line x1="80" y1="166" x2="62" y2="158" />
          <line x1="106" y1="200" x2="106" y2="220" />
          <line x1="134" y1="200" x2="134" y2="220" />
        </g>
        <path
          className="pip-edge"
          d="M120 38 C128 72 152 84 164 110 C177 138 173 174 148 195 C135 206 105 206 92 195 C67 174 63 138 76 110 C88 84 112 72 120 38 Z"
          fill={`url(#${flame})`}
          strokeWidth="6"
          strokeLinejoin="round"
          paintOrder="stroke"
        />
        <path
          d="M120 92 C126 112 140 122 147 140 C154 160 151 182 138 192 C130 199 110 199 102 192 C89 182 86 160 93 140 C100 122 114 112 120 92 Z"
          fill={`url(#${core})`}
          opacity="0.92"
        />
        <g className="pip-eyes pip-eye" fill="#131316">
          <rect x="106" y="146" width="11" height="32" rx="5.5" />
          <rect x="123" y="146" width="11" height="32" rx="5.5" />
        </g>
        <g className="pip-arm">
          <line className="pip-outline" x1="160" y1="166" x2="186" y2="148" strokeWidth="19" strokeLinecap="round" />
          <line className="pip-ink" x1="160" y1="166" x2="186" y2="148" stroke="#131316" strokeWidth="11" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}
