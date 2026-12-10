/**
 * The mark: one fused lowercase p, every corner eased. The outline and the
 * counter are a single path on the 9 × 15 grid, set inside a 16-unit box so
 * the optical centre matches the old pixel P.
 *
 * Radii: outer 1.0 unit, counter 0.75. Below 24px, use the 16-unit optical
 * variant where the counter is drawn at 3.2 units so it does not close.
 */
const D = [
  "M0 1 Q0 0 1 0 L8 0 Q9 0 9 1 L9 8 Q9 9 8 9 L4 9",
  "Q3 9 3 10 L3 14 Q3 15 2 15 L1 15 Q0 15 0 14 Z",
  "M3 3.75 Q3 3 3.75 3 L5.25 3 Q6 3 6 3.75 L6 5.25",
  "Q6 6 5.25 6 L3.75 6 Q3 6 3 5.25 Z",
].join(" ");

export default function PtypeMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      <g transform="translate(3.5 0.5)">
        <path d={D} fill="currentColor" fillRule="evenodd" />
      </g>
    </svg>
  );
}
