import type { Metadata } from "next";
import { IconLocal, IconCheck, IconRewind } from "@/components/PixelIcons";
import SiteNav from "@/components/v2/SiteNav";
import SiteFooter from "@/components/v2/SiteFooter";
import SplitWords from "@/components/v2/SplitWords";
import Reveal from "@/components/v2/Reveal";
import Parallax from "@/components/v2/Parallax";
import ZoomWall from "@/components/v2/ZoomWall";
import Highlight from "@/components/v2/Highlight";
import RoleTicker from "@/components/v2/RoleTicker";
import s from "./new.module.css";

export const metadata: Metadata = {
  title: "ptype — AI that runs on your machine",
  description:
    "Software that runs on hardware you own. proto Engine is a team of agents on your computer: it reads the project, makes the change, and tells you what it could not verify.",
  robots: { index: false, follow: false },
};

const PILLARS = [
  {
    title: "Local by default",
    body: "Ollama on this machine, or any OpenAI-compatible endpoint you point it at. Your files, the model and the record of what changed stay on your disk.",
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
];

const STEPS: [string, string, string][] = [
  ["01", "You describe the work", "One sentence at the prompt, the way you would ask someone sitting next to you."],
  ["02", "It writes the files", "proto Engine reads the project, makes the change, and runs the checks against what it produced."],
  ["03", "It says what it checked", "Tests, diagnostics, the page itself. What passed is stated plainly; what nobody checked is marked unverified."],
];

export default function NewSite() {
  return (
    <div className={s.v2}>
      <SiteNav />

      <main>
        <section className={s.hero}>
          <div className={s.wrap}>
            <div className={s.heroGrid}>
              <h1 className={s.h1}>
                <SplitWords text="AI that runs on your machine" />
              </h1>

              <div className={s.heroAside}>
                <p className={s.lede}>
                  Software that runs on hardware you own. proto Engine is a group of agents on your
                  computer: name one with an @mention and it reads the project, makes the change,
                  and tells you what it could not verify.
                </p>
                <div className={s.actions}>
                  <a className={s.btnQuiet} href="/proto">
                    Meet proto Engine <span aria-hidden="true">→</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <ZoomWall />

        <section className={`${s.claims} ${s.claimGrey}`}>
          <div className={`${s.wrap} ${s.claimWrap}`}>
            <Reveal>
              <p className={s.claim}>
                proto&rsquo;s at the center of <Highlight>you</Highlight>.
              </p>
            </Reveal>
          </div>
        </section>

        <section className={`${s.claims} ${s.claimPaper}`}>
          <div className={s.wrap}>
            <Reveal>
              <RoleTicker />
            </Reveal>
          </div>
        </section>

        <section className={`${s.claims} ${s.claimGrey}`}>
          <div className={`${s.wrap} ${s.claimWrap}`}>
            <Reveal>
              <p className={`${s.claim} ${s.claimRight}`}>
                completely free, <Highlight>forever</Highlight>.
              </p>
            </Reveal>
          </div>
        </section>

        <section className={s.manifesto}>
          <div className={`${s.wrap} ${s.manifestoGrid}`}>
            <Reveal>
              <h2 className={s.display}>Local</h2>
              <p className={s.bodyLight}>
                A prompt stays on this machine unless you chose a hosted model. The files it writes
                are files you can open. The record of what changed is a folder you can copy, back
                up, or hand to someone else.
              </p>
            </Reveal>
          </div>
        </section>

        <section className={s.pillars}>
          <div className={s.wrap}>
            <div className={s.cardGrid}>
              {PILLARS.map(({ title, body, Icon }, i) => (
                <Reveal key={title} delay={i * 0.08}>
                  <article className={s.card}>
                    <Icon className={s.cardIcon} />
                    <div>
                      <h3 className={s.cardTitle}>{title}</h3>
                      <p className={s.cardBody}>{body}</p>
                    </div>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section className={s.steps}>
          <div className={s.wrap}>
            <Reveal>
              <h2 className={`${s.display} ${s.displayLight}`}>A Turn</h2>
            </Reveal>

            <ol className={s.stepList}>
              {STEPS.map(([num, title, body], i) => (
                <Reveal key={num} delay={i * 0.08}>
                  <li className={s.step}>
                    <span className={s.stepNum}>{num}</span>
                    <h3 className={s.stepTitle}>{title}</h3>
                    <p className={s.stepBody}>{body}</p>
                  </li>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <section className={s.close}>
          <div className={s.closeMedia}>
            <Parallax className={s.closeParallax} strength={28}>
              <div className={s.closeImg} />
            </Parallax>
          </div>

          <div className={s.wrap}>
            <Reveal className={s.closePanel}>
              <h2 className={s.closeTitle}>Start in the folder you are working in.</h2>
              <p className={s.body}>
                One binary and the engine it starts. Point it at your own model, or none, and it
                tells you which one it used.
              </p>
              <div className={s.actions}>
                <a className={s.btnSolid} href="/proto">
                  Meet proto Engine
                </a>
                <a className={s.btnQuiet} href="/foragents">
                  Read the docs <span aria-hidden="true">→</span>
                </a>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
