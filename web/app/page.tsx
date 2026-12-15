import type { Metadata } from "next";
import PtypeMark from "@/components/PtypeMark";
import { IconLocal, IconCheck, IconRewind, IconMemory } from "@/components/PixelIcons";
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

const FEATURES = [
  {
    title: "Local by default",
    body: "Ollama on this machine, or any endpoint you point it at. Your files, the model and the record of what changed stay on your disk.",
    Icon: IconLocal,
  },
  {
    title: "Checked, not claimed",
    body: "Running a check and passing one are recorded separately. Work that nobody verified is marked as such instead of left standing.",
    Icon: IconCheck,
  },
  {
    title: "Rewind restores files",
    body: "Going back forks the conversation and puts every file written since that point back where it was. Not just the transcript.",
    Icon: IconRewind,
  },
  {
    title: "The record is yours",
    body: "Every file it writes is a file you can open. What changed is a folder you can copy, back up, or hand to someone else.",
    Icon: IconMemory,
  },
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
        <section className={s.cards}>
          <article className={`${s.card} ${s.visionCard}`}>
            <div className={s.cardTop}>
              <PtypeMark className={s.cardMark} />
            </div>

            <div className={s.cardFoot}>
              <h1 className={s.vision}>
                We build AI
                <br />
                that runs on
                <Cycle phrases={PHRASES} />
              </h1>
              <a className={s.pill} href="/proto">
                See proto Engine <span aria-hidden="true">→</span>
              </a>
            </div>
          </article>

          <article className={`${s.card} ${s.productCard}`}>
            <div className={s.cardTop}>
              <img
                className={s.productMark}
                src="/brand/proto-agent-white.svg"
                alt=""
                width={26}
                height={26}
              />
            </div>

            <div className={s.cardFoot}>
              <h2 className={s.productTitle}>proto Engine is free and open source.</h2>
              <p className={s.productBody}>
                A team of agents on your computer. Name one with an @mention: it reads the project,
                makes the change, and says what it could not verify.
              </p>
              <a className={s.pill} href="/proto">
                Meet proto Engine <span aria-hidden="true">→</span>
              </a>
            </div>
          </article>
        </section>

        <section className={s.features} aria-label="How it works">
          {FEATURES.map(({ title, body, Icon }) => (
            <article key={title} className={s.feature}>
              <Icon className={s.featureIcon} />
              <div>
                <h3 className={s.featureTitle}>{title}</h3>
                <p className={s.featureBody}>{body}</p>
              </div>
            </article>
          ))}
        </section>
      </main>

      <footer className={s.foot} id="footer">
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
