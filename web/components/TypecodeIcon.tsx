import MetallicPaint from "./reactbits/MetallicPaint/MetallicPaint";
import styles from "./TypecodeIcon.module.css";

/**
 * The Typecode app icon: a macOS-style rounded square with a liquid metal "t".
 *
 * The tile stays paper in both themes rather than inverting. A single narrow
 * glyph catches too little of the metal's light bands to read on a black tile,
 * and an app icon reading as an object (light tile, soft shadow) is what makes
 * it a macOS icon rather than another page element.
 */
export default function TypecodeIcon() {
  return (
    <div className={styles.icon} role="img" aria-label="Typecode">
      <span className={styles.metal} aria-hidden="true">
        <MetallicPaint
          text="t"
          fontFamily="Switzer"
          fontWeight={900}
          color="#eef2f8"
          backgroundColor="transparent"
          lightMode
          density={0.42}
          softness={0.42}
          dispersion={0.35}
          angle={38}
          speed={0.24}
          scale={0.98}
          mouseTilt={0.4}
          dpr={1.5}
        />
      </span>
    </div>
  );
}
