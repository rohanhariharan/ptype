import type { CSSProperties } from "react";

/** The start page's 3×3 motif, small enough to sit in a line of text. */
export default function MotifSpinner({ size = 16 }: { size?: number }) {
  return (
    <span
      className="motif-spinner"
      style={{ "--ms-size": `${size}px`, width: size, height: size } as CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} style={{ animationDelay: `${i * -0.9}s` }} />
      ))}
    </span>
  );
}
