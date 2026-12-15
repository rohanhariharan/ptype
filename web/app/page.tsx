import type { Metadata } from "next";
import PtypeMark from "@/components/PtypeMark";
import Cycle from "@/components/home/Cycle";
import s from "./home.module.css";

export const metadata: Metadata = {
  title: "ptype — AI that runs on your machine",
  description:
    "ptype builds AI software that runs on hardware you own. proto Engine is a desktop console for a group of agents: it reads the project, makes the change, and says what it could not verify.",
  alternates: { canonical: "/" },
};

const PHRASES = [
  "your machine.",
  "your files.",
  "your own model.",
  "hardware you own.",
  "the network you have.",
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

      <main className={s.hero}>
        <p className={s.notice}>
          <a href="/proto">
            proto Engine is free and open source <span aria-hidden="true">→</span>
          </a>
        </p>

        <h1 className={s.statement}>
          We build AI that runs on
          <span className={s.cycleLine}>
            <Cycle phrases={PHRASES} />
          </span>
        </h1>

        <p className={s.lede}>
          proto Engine is a desktop console for a group of agents. Name one with an @mention: it
          reads the project, makes the change, and says what it could not verify.
        </p>

        <a className={s.action} href="/proto">
          Meet proto Engine <span aria-hidden="true">→</span>
        </a>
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
