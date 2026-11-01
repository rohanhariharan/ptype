/**
 * The mark: the same 3 × 5 pixel P as the favicon, drawn on the same 16-unit
 * grid — two-unit cells with a one-unit gap, so each pixel stays visible.
 */
const LIT: [number, number][] = [
  [0, 0],
  [1, 0],
  [2, 0],
  [0, 1],
  [2, 1],
  [0, 2],
  [1, 2],
  [2, 2],
  [0, 3],
  [0, 4],
];

export default function PtypeMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {LIT.map(([col, row]) => (
        <rect
          key={`${col}-${row}`}
          x={4 + 3 * col}
          y={1 + 3 * row}
          width="2"
          height="2"
          fill="currentColor"
        />
      ))}
    </svg>
  );
}
