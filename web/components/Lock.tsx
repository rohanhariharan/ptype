import styles from "./Lock.module.css";

/**
 * A padlock that opens: the shackle lifts and swings out, the body hangs, then
 * the shackle snaps home with a small click.
 *
 * Hand-built. The supplied Lottie only clicks in place — its body and shackle
 * are static shapes, so its "unlock" is three spark lines, not a lock opening.
 *
 * Colours come from the hero: `--plate` is the tile behind it, `--glyph` is the
 * mark on that tile, so the pair flips with the page theme.
 */
export default function Lock({ className }: { className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      <svg className={styles.svg} viewBox="0 0 100 120" fill="none">
        <path
          className={styles.shackle}
          d="M32 56V40a18 18 0 0 1 36 0v16"
          strokeWidth="11"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <g className={styles.body}>
          <rect x="18" y="52" width="64" height="52" rx="13" className={styles.face} />
          <circle cx="50" cy="72" r="6" className={styles.hole} />
          <rect x="48" y="75" width="4" height="11" rx="2" className={styles.hole} />
        </g>
      </svg>
    </span>
  );
}
