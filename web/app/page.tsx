import type { Metadata } from "next";
import PtypeMark from "@/components/PtypeMark";
import WhirMark from "@/components/home/WhirMark";
import Cycle from "@/components/home/Cycle";
import s from "./home.module.css";

export const metadata: Metadata = {
  title: "ptype — software that runs on your machine",
  description:
    "ptype builds software that runs on hardware you own. whir is the open multiplexer for agents; proto Engine is a console for agents; foreword is a reader that explains what it reads.",
  alternates: { canonical: "/" },
};

const PHRASES = [
  "your machine.",
  "your files.",
  "your own model.",
  "hardware you own.",
];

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

      <main className={s.main}>
        <section className={s.cards} aria-label="ptype">
          <article className={`${s.card} ${s.whir}`}>
            <span className={s.grain} aria-hidden="true" />

            <a
              className={s.cardMark}
              href="mailto:hello@ptype.app?subject=whir"
              aria-label="whir"
            >
              <WhirMark className={s.whirMark} />
            </a>

            <div className={s.copy}>
              <h2 className={s.title}>whir is the open multiplexer for agents.</h2>
              <p className={s.body}>
                Panes for every agent. Sessions that outlive the window. A local daemon you attach
                to from anywhere.
              </p>
            </div>

            <a className={s.pill} href="mailto:hello@ptype.app?subject=whir">
              Follow the build <span aria-hidden="true">→</span>
            </a>
          </article>

          <article className={`${s.card} ${s.company}`}>
            <div className={s.copy}>
              <h1 className={s.title}>
                <span className={s.line}>We make software</span>
                <span className={s.line}>that runs on</span>
                <Cycle phrases={PHRASES} />
              </h1>
            </div>

            <a className={s.pill} href="/proto">
              See proto Engine <span aria-hidden="true">→</span>
            </a>
          </article>
        </section>
      </main>

      <footer className={s.foot}>
        <span>© 2026 ptype</span>
        <nav className={s.footLinks} aria-label="Footer">
          <a href="/proto">proto Engine</a>
          <a href="/foragents">Docs</a>
          <a href="/legal">Legal</a>
          <a href="mailto:hello@ptype.app">Contact</a>
        </nav>
      </footer>
    </div>
  );
}
