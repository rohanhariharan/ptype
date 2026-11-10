// Typecode mascot — the little rainbow fire. Waving arm + blink, straight from the brand mark.
export default function Pip({ className }: { className?: string }) {
  return (
    <svg
      className={className ?? "pip-svg"}
      viewBox="0 0 240 250"
      role="img"
      aria-label="Typecode mascot, waving"
    >
      <defs>
        <linearGradient id="pip-flame" gradientUnits="userSpaceOnUse" x1="70" y1="205" x2="170" y2="45">
          <stop offset="0%" stopColor="#FFB59E" />
          <stop offset="22%" stopColor="#FFE2A0" />
          <stop offset="44%" stopColor="#B7F0C8" />
          <stop offset="66%" stopColor="#A6E8FF" />
          <stop offset="88%" stopColor="#C3B8FF" />
          <stop offset="100%" stopColor="#FFB59E" />
        </linearGradient>
        <linearGradient id="pip-core" gradientUnits="userSpaceOnUse" x1="120" y1="92" x2="120" y2="198">
          <stop offset="0%" stopColor="#FFE2A0" />
          <stop offset="55%" stopColor="#FFB59E" />
          <stop offset="100%" stopColor="#FF5B2E" />
        </linearGradient>
      </defs>

      <g className="pip-bob">
        {/* legs + resting arm sit behind the body */}
        <g stroke="#131316" strokeWidth="11" strokeLinecap="round">
          <line x1="80" y1="166" x2="62" y2="158" />
          <line x1="106" y1="200" x2="106" y2="220" />
          <line x1="134" y1="200" x2="134" y2="220" />
        </g>

        <path
          d="M120 38 C128 72 152 84 164 110 C177 138 173 174 148 195 C135 206 105 206 92 195 C67 174 63 138 76 110 C88 84 112 72 120 38 Z"
          fill="url(#pip-flame)"
        />
        <path
          d="M120 92 C126 112 140 122 147 140 C154 160 151 182 138 192 C130 199 110 199 102 192 C89 182 86 160 93 140 C100 122 114 112 120 92 Z"
          fill="url(#pip-core)"
          opacity="0.92"
        />

        <g className="pip-eyes" fill="#131316">
          <rect x="106" y="146" width="11" height="32" rx="5.5" />
          <rect x="123" y="146" width="11" height="32" rx="5.5" />
        </g>

        {/* the waving arm — in front of the body */}
        <g className="pip-arm">
          <line x1="160" y1="166" x2="186" y2="148" stroke="#131316" strokeWidth="11" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}
