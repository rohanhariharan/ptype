import { useId } from "react";

/** The five blues, one per lit cell, darkest at the top left, lightest at the
 *  foot of the stem. The same ramp as the app icon. */
export const BLUES = ["#2b4976", "#33568c", "#42679f", "#5279b4", "#6a93d2"];

/** The T in a 3 x 3: the top row, then the middle column below it. */
export const T_CELLS: [number, number][] = [
  [0, 0],
  [1, 0],
  [2, 0],
  [1, 1],
  [1, 2],
];

const GAP = 1.65;
const TILE = (70 - GAP * 2) / 3;

/**
 * The Typecode mark: the 3 x 3 matrix, with the T in the lit cells. On its own
 * plate it is the app icon. Dropped onto an existing surface (the tab bar) it
 * draws the lit cells only, so the letter sits on the surface instead of in a
 * box.
 */
export default function TypecodeMark({
  size = 24,
  className,
  plate = true,
}: {
  size?: number;
  className?: string;
  plate?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const clip = `typecode-clip-${uid}`;

  return (
    <svg className={className} width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      {plate ? (
        <defs>
          <clipPath id={clip}>
            <rect x="5" y="5" width="70" height="70" rx="16" />
          </clipPath>
        </defs>
      ) : null}

      <g clipPath={plate ? `url(#${clip})` : undefined}>
        {plate ? (
          <>
            <rect x="5" y="5" width="70" height="70" fill="#15161a" />
            {Array.from({ length: 9 }, (_, i) => {
              const r = Math.floor(i / 3);
              const c = i % 3;
              const lit = T_CELLS.some(([tc, tr]) => tc === c && tr === r);
              if (lit) return null;
              return (
                <rect
                  key={`off-${i}`}
                  x={5 + c * (TILE + GAP)}
                  y={5 + r * (TILE + GAP)}
                  width={TILE}
                  height={TILE}
                  rx={TILE * 0.22}
                  fill="#202227"
                />
              );
            })}
          </>
        ) : null}

        {T_CELLS.map(([c, r], i) => (
          <rect
            key={`on-${i}`}
            x={5 + c * (TILE + GAP)}
            y={5 + r * (TILE + GAP)}
            width={TILE}
            height={TILE}
            rx={TILE * 0.22}
            fill={BLUES[i]}
          />
        ))}
      </g>
    </svg>
  );
}
