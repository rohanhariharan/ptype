import type { Metadata } from "next";
import SiteNav from "@/components/v2/SiteNav";
import SiteFooter from "@/components/v2/SiteFooter";
import SplitWords from "@/components/v2/SplitWords";
import Reveal from "@/components/v2/Reveal";
import PermissionDemo from "@/components/v2/PermissionDemo";
import s from "@/app/new/new.module.css";
import p from "./proto.module.css";

export const metadata: Metadata = {
  title: "proto Engine — ptype",
  description:
    "A desktop console for a group of agents. Name one with an @mention and it takes the turn: it reads your project, runs the tools, and leaves the record where you can read it.",
  robots: { index: false, follow: false },
};

/* The team, in the colours the app gives them. */
const ROLES = [
  { name: "General", color: "#6b5bd2" },
  { name: "Intern", color: "#b45309" },
  { name: "Researcher", color: "#1d4ed8" },
  { name: "Writer", color: "#0f766e" },
  { name: "Coder", color: "#4338ca" },
  { name: "Critic", color: "#be123c" },
  { name: "Planner", color: "#047857" },
  { name: "Tester", color: "#7c3aed" },
];

/* What "local" actually means here, in plain terms. */
const LOCAL: [string, string][] = [
  [
    "The engine is local",
    "It runs under the app's own binary and listens on a port on this machine. There is no service in the middle and nothing to sign into.",
  ],
  [
    "The files are yours",
    "Chats, context and every file it writes sit in the project folder. The record is a folder you can copy, back up, or hand to someone else.",
  ],
  [
    "The model is your choice",
    "Ollama on this machine, or any OpenAI-compatible endpoint you point it at. A hosted model is used only when you choose one.",
  ],
];

export default function ProtoAgent() {
  return (
    <div className={s.v2}>
      <SiteNav active="proto" />

      <main>
        <section className={p.hero}>
          <div className={s.wrap}>
            <h1 className={p.h1}>
              <SplitWords text="A team you can address." />
            </h1>

            <div className={p.heroFoot}>
              <p className={p.lede}>
                proto Engine is a desktop console for a group of agents. You name one with an
                @mention, and that one takes the turn: it reads your project, runs the tools, and
                leaves the record where you can read it.
              </p>
              <p className={p.meta}>
                Runs from the repository today. There is no installer yet.
              </p>
            </div>
          </div>
        </section>

        <section className={`${p.section} ${p.grey}`}>
          <div className={s.wrap}>
            <div className={p.split}>
              <Reveal>
                <h2 className={p.h2}>Teams <span className={p.wip}>(WIP)</span></h2>
                <p className={p.body}>
                  General answers when nobody is addressed. Everyone else waits for their name.
                  Type @ and the group menu opens; the message goes out with a line saying who it
                  was for, and the transcript keeps it.
                </p>
              </Reveal>

              <Reveal delay={0.1}>
                <div className={p.message}>
                  <span className={p.chip} style={{ background: "#1d4ed8" }}>
                    @Researcher
                  </span>
                  <span className={p.messageText}>what changed in this repo this week?</span>
                </div>

                <div className={p.chips}>
                  {ROLES.map((role) => (
                    <span
                      key={role.name}
                      className={p.chip}
                      style={{ background: role.color }}
                    >
                      {role.name}
                    </span>
                  ))}
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <section className={`${p.section} ${p.paper}`}>
          <div className={s.wrap}>
            <Reveal>
              <div className={p.demoHead}>
                <h2 className={p.h2}>Permissions</h2>
                <p className={p.body}>
                  Every command, every write outside the folder, every tool that would leave the
                  machine stops at a card in the transcript and waits for you. The answer is kept
                  with the turn, so the record shows what you allowed.
                </p>
              </div>
            </Reveal>

            <Reveal delay={0.1}>
              <PermissionDemo />
            </Reveal>
          </div>
        </section>

        <section className={`${p.section} ${p.ink}`}>
          <div className={s.wrap}>
            <div className={p.split}>
              <Reveal>
                <h2 className={`${p.h2} ${p.h2Light}`}>Context &amp; Responses</h2>
                <p className={`${p.body} ${p.bodyInk}`}>
                  A chat has one context file. Every agent reads it before answering, so the goal,
                  the constraints and the decisions already made are in front of them before the
                  first word. The full history goes with the turn.
                </p>
              </Reveal>

              <Reveal delay={0.1}>
                <div className={p.card}>
                  <p className={p.fileName}>CHATCONTEXT.md</p>
                  <p className={p.cardText}>
                    What this chat is about. Every agent reads this before answering, so put the
                    facts that should survive the turn here: the goal, the constraints, names,
                    dates, and decisions already made.
                  </p>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <section className={`${p.section} ${p.paper}`}>
          <div className={s.wrap}>
            <div className={p.split}>
              <Reveal>
                <h2 className={p.h2}>Verifiable Work</h2>
                <p className={p.body}>
                  The answer is not the only thing kept. Each run is a work log on a spine,
                  compressed to a tally when it ends. Changed files open side by side, every
                  diagram is written into the project, and a rewind puts the files back.
                </p>
              </Reveal>

              <Reveal delay={0.1}>
                <div className={p.card}>
                  <p className={p.fileName}>This turn</p>
                  <p className={p.tally}>
                    Worked<span>2 Read</span><span>1 Write</span><span>1 Run</span>
                  </p>
                  <div className={p.rows}>
                    <div className={p.row}>
                      <b>web/app/proto/page.tsx</b>
                      <span>+64 −12</span>
                    </div>
                    <div className={p.row}>
                      <b>diagrams/01-flow.mmd</b>
                      <span>written</span>
                    </div>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <section className={`${p.section} ${p.grey}`}>
          <div className={s.wrap}>
            <Reveal>
              <h2 className={p.h2}>Local</h2>
              <p className={p.body}>
                The engine runs under the app&rsquo;s own binary and listens on a port on this
                machine. Chats, context and the files it writes live in the project folder. Nothing
                leaves unless you point it at a hosted model.
              </p>
            </Reveal>

            <Reveal delay={0.1}>
              <div className={p.localGrid}>
                {LOCAL.map(([title, body]) => (
                  <div key={title} className={p.localCard}>
                    <h3 className={p.localTitle}>{title}</h3>
                    <p className={p.localText}>{body}</p>
                  </div>
                ))}
              </div>

              <p className={p.localLine}>
                No queue. No rented compute. No copy of your work on someone else&rsquo;s disk.
              </p>
            </Reveal>
          </div>
        </section>

        <section className={`${p.section} ${p.ink}`}>
          <div className={s.wrap}>
            <div className={p.split}>
              <Reveal>
                <h2 className={`${p.h2} ${p.h2Light}`}>Open source</h2>
                <p className={`${p.body} ${p.bodyInk}`}>
                  The engine, the app and this site are one repository under the MIT licence. Clone
                  it, read it, change it, ship it. No account, no key, no telemetry.
                </p>
              </Reveal>

              <Reveal delay={0.1}>
                <div className={p.card}>
                  <p className={p.fileName}>MIT · one repository</p>
                  <p className={p.cardText}>
                    git clone https://github.com/rohanhariharan/ptype
                  </p>
                  <a
                    className={p.sourceLink}
                    href="https://github.com/rohanhariharan/ptype"
                  >
                    Browse the source <span aria-hidden="true">→</span>
                  </a>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <section className={p.close}>
          <div className={s.wrap}>
            <Reveal>
              <h2 className={p.closeTitle}>Open the folder. Address the team.</h2>
              <p className={p.body}>
                proto Engine runs from the repository today: clone it, build the bundle, open the
                app. There is no installer yet.
              </p>
              <div className={s.actions}>
                <a className={s.btnSolid} href="/foragents">
                  Read the docs
                </a>
                <a className={s.btnQuiet} href="/new">

                  Back to ptype <span aria-hidden="true">→</span>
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
