/**
 * Three glyphs for the three cards, drawn on the same 16-unit grid as the mark.
 * Square caps and mitres keep them in the pixel family without a 2 px cell.
 */

const STROKE = {
  stroke: "currentColor",
  strokeWidth: 1.7,
  fill: "none",
  strokeLinecap: "square" as const,
  strokeLinejoin: "miter" as const,
};

/** Local: a house with a lit room inside it. */
export function IconLocal({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      <path {...STROKE} d="M1.6 7.4 L8 1.6 L14.4 7.4" />
      <path {...STROKE} d="M3.2 6.9 V14.4 H12.8 V6.9" />
      <rect className="px-lit" x="6.7" y="9.4" width="2.6" height="2.6" fill="currentColor" />
    </svg>
  );
}

/** Checked: a tick that draws itself, then holds. */
export function IconCheck({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      <path
        className="px-draw"
        {...STROKE}
        d="M2.6 8.6 L6.4 12.4 L13.4 3.2"
        pathLength={1}
      />
    </svg>
  );
}

/** Rewind: two left-pointing triangles. */
export function IconRewind({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      <g className="px-rewind" fill="currentColor">
        <path d="M8.2 2 L2.2 8 L8.2 14 Z" />
        <path d="M14.2 2 L8.6 8 L14.2 14 Z" />
      </g>
    </svg>
  );
}

/** Personal: rows of history with the remembered one lit. */
export function IconMemory({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      <path {...STROKE} d="M2.4 3.4 H13.6" />
      <path {...STROKE} d="M2.4 8 H13.6" />
      <path {...STROKE} d="M2.4 12.6 H8.6" />
      <rect className="px-lit" x="10.4" y="11.4" width="2.6" height="2.6" fill="currentColor" />
    </svg>
  );
}

/** Simple: one arrow, one step. */
export function IconSimple({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      <path {...STROKE} d="M2.6 8 H12" />
      <path {...STROKE} d="M8.2 4.2 L12.2 8 L8.2 11.8" />
    </svg>
  );
}

/** A chrome padlock. The shackle swings on a hinge at its right foot. */
export function IconLock({ className, angle = 0 }: { className?: string; angle?: number }) {
  return (
    <svg className={className} viewBox="3.6 9.4 16.8 12.4" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="ptype-chrome" x1="4" y1="2" x2="20" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.32" stopColor="#c9d3e2" />
          <stop offset="0.55" stopColor="#f6f9ff" />
          <stop offset="0.78" stopColor="#93a1b8" />
          <stop offset="1" stopColor="#e6ecf6" />
        </linearGradient>
      </defs>
      <rect x="5" y="11" width="14" height="10" rx="2.4" fill="url(#ptype-chrome)" />
      <g
        className="px-shackle"
        style={{ transform: `rotate(${-angle}deg)`, transformOrigin: "15.6px 11px" }}
        stroke="url(#ptype-chrome)"
        strokeWidth="2.3"
        strokeLinecap="square"
      >
        <path d="M8.4 11 V7.6 A3.6 3.6 0 0 1 15.6 7.6 V11" />
      </g>
    </svg>
  );
}
