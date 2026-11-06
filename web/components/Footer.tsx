import PtypeMark from "./PtypeMark";
import styles from "./Footer.module.css";

const PRODUCT: [string, string][] = [
  ["/typecode", "Typecode"],
  ["/autonomy", "Autonomy"],
  ["/pricing", "Pricing"],
  ["/downloads", "Downloads"],
  ["/docs", "Docs"],
];

const COMPANY: [string, string][] = [
  ["mailto:hello@ptype.app", "Contact"],
  ["/foragents", "For agents"],
  ["/legal", "Legal"],
];

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className="wrap">
        <div className={styles.top}>
          <div>
            <a className={styles.brand} href="/" aria-label="ptype home">
              <PtypeMark className={styles.mark} />
              ptype
            </a>
            <p className={styles.line}>
              Software that runs on hardware you own. No queue, no rented compute, no copy of your
              work on someone else&apos;s disk.
            </p>
          </div>

          <nav className={styles.cols} aria-label="Footer">
            <div className={styles.col}>
              <h2>Product</h2>
              <ul>
                {PRODUCT.map(([href, label]) => (
                  <li key={href}>
                    <a href={href}>{label}</a>
                  </li>
                ))}
              </ul>
            </div>

            <div className={styles.col}>
              <h2>Company</h2>
              <ul>
                {COMPANY.map(([href, label]) => (
                  <li key={href}>
                    <a href={href}>{label}</a>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>

        <div className={styles.base}>
          <span>&copy; 2026 ptype</span>
          <span>ptype.app</span>
        </div>
      </div>
    </footer>
  );
}
