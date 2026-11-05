import type { CSSProperties } from "react";
import { BLUES, T_CELLS } from "./TypecodeMark";

/** The start page's 3 x 3 matrix, small enough to sit in a line of text. The
 *  T is lit, everything else is a faint cell. */
export default function TypecodeSpinner({ size = 16 }: { size?: number }) {
  const lit = new Map(T_CELLS.map(([c, r], i) => [`${c},${r}`, BLUES[i]]));

  return (
    <span
      className="typecode-spinner"
      style={{ "--ts-size": `${size}px`, width: size, height: size } as CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: 9 }, (_, i) => {
        const r = Math.floor(i / 3);
        const c = i % 3;
        const color = lit.get(`${c},${r}`);
        return (
          <i
            key={i}
            style={{
              animationDelay: `${i * -0.9}s`,
              background: color ?? "var(--faint)",
            }}
          />
        );
      })}
    </span>
  );
}
