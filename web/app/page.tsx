import type { Metadata } from "next";
import PtypeMark from "@/components/PtypeMark";
import s from "./home.module.css";

export const metadata: Metadata = {
  title: "ptype — software that runs on your machine",
  description:
    "ptype builds software that runs on hardware you own. whir is the open multiplexer for agents; proto Engine is a console for agents; foreword is a reader that explains what it reads.",
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <div className={s.page}>
      <header className={s.bar}>
        <a className={s.brand} href="/" aria-label="ptype home">
          <PtypeMark className={s.mark} />
          <span>ptype</span>
        </a>

        <nav className={s.links} aria-label="Primary">
          <a href="/proto">proto Engine</a>
          <a href="/foragents">Docs</a>
        </nav>
      </header>

      <main className={s.stage}>
        <section className={`${s.panel} ${s.whir}`}>
          <span className={s.grain} aria-hidden="true" />
          <span className={s.grid} aria-hidden="true" />

          <div className={s.whirCopy}>
            <h1 className={s.whirTitle}>whir is the open multiplexer for agents.</h1>

            <a
              className={`${s.pill} ${s.pixel}`}
              href="mailto:hello@ptype.app?subject=whir"
            >
              Follow the build <span aria-hidden="true">→</span>
            </a>
          </div>
        </section>

        <section className={`${s.panel} ${s.company}`}>
          <h2 className={s.statement}>ptype makes software that runs on your machine.</h2>
        </section>
      </main>

      <footer className={s.foot}>
        <span className={s.pixel}>© 2026 ptype</span>
        <nav className={`${s.footLinks} ${s.pixel}`} aria-label="Footer">
          <a href="/proto">proto Engine</a>
          <a href="/foragents">Docs</a>
          <a href="/legal">Legal</a>
          <a href="mailto:hello@ptype.app">Contact</a>
        </nav>
      </footer>
    </div>
  );
}
