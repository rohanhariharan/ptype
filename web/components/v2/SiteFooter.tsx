import PtypeMark from "@/components/PtypeMark";
import s from "@/app/new/new.module.css";

export default function SiteFooter() {
  return (
    <footer className={s.footer}>
      <div className={`${s.wrap} ${s.footerGrid}`}>
        <div className={s.footerBrand}>
          <a className={s.brandLight} href="/new" aria-label="ptype home">
            <PtypeMark className={s.mark} />
            <span>ptype</span>
          </a>
          <p className={s.footerLine}>
            Software that runs on hardware you own. No queue, no rented compute, no copy of your
            work on someone else&apos;s disk.
          </p>
        </div>

        <nav className={s.footerCols} aria-label="Footer">
          <div className={s.footerCol}>
            <h2>Product</h2>
            <ul>
              <li>
                <a href="/proto">proto Engine</a>
              </li>
              <li>
                <a href="/foragents">Docs</a>
              </li>
            </ul>
          </div>
          <div className={s.footerCol}>
            <h2>Company</h2>
            <ul>
              <li>
                <a href="mailto:hello@ptype.app">Contact</a>
              </li>
              <li>
                <a href="https://github.com/rohanhariharan/ptype">Source</a>
              </li>
              <li>
                <a href="/foragents">For agents</a>
              </li>
              <li>
                <a href="/legal">Legal</a>
              </li>
            </ul>
          </div>
        </nav>
      </div>

      <div className={`${s.wrap} ${s.footerBase}`}>
        <span>© 2026 ptype</span>
        <span>ptype.app</span>
      </div>
    </footer>
  );
}
