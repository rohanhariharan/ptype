import type { Metadata } from "next";
import type { ReactNode } from "react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import PipMatrix from "@/components/PipMatrix";
import LockMatrix from "@/components/LockMatrix";
import TerminalMatrix from "@/components/TerminalMatrix";
import styles from "./company.module.css";

export const metadata: Metadata = {
  title: "ptype AI",
  description:
    "ptype builds AI software that runs on hardware you own. Typecode, the first product, files a request, writes real files, verifies them and commits what passes.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "ptype AI",
    description: "AI that runs on your machine. Completely on your terms.",
    url: "https://ptype.app",
    siteName: "ptype",
    type: "website",
  },
};

/** A fair, plain comparison. Keep the rows factual; no invented claims. */
const COMPARE: { label: string; typecode: string; cursor: string }[] = [
  {
    label: "Where the model runs",
    typecode:
      "Ollama on this machine, any OpenAI compatible endpoint, or Anthropic — chosen per worker.",
    cursor: "Cursor's hosted models, through your Cursor plan.",
  },
  {
    label: "Account",
    typecode: "None. Install and use it.",
    cursor: "Required.",
  },
  {
    label: "Where the work happens",
    typecode:
      "On the machine in front of you. Nothing leaves unless you point it at a remote model.",
    cursor: "Prompts and context go to Cursor's servers.",
  },
  {
    label: "What counts as done",
    typecode: "The checks pass, then the step is committed.",
    cursor: "The agent edits; you review and accept.",
  },
  {
    label: "The shape",
    typecode: "A desktop harness: requests, workbench, terminal and mesh in one window.",
    cursor: "An editor with AI inside.",
  },
  {
    label: "Price",
    typecode: "Free for local use. Paid plans add sync, hosting and teams.",
    cursor: "Free tier; paid plans from $20 a month.",
  },
];

/** New capabilities, in the order they change the daily loop. */
const NEW_FEATURES: [string, string][] = [
  [
    "Connectors",
    "Finished and failed runs post to Slack, Discord or any webhook. The agent can send a summary when you ask it to.",
  ],
  [
    "Skills",
    "Reusable working instructions, built in or written by you. The right one loads for the task, and project rules travel with the code.",
  ],
  [
    "Visual checks",
    "Headless Chrome at 390 and 1440. Console errors, overflow, broken images and markup/CSS drift are reported before the work counts as done.",
  ],
  [
    "Rewind",
    "Every message has a quiet rewind. Restore the files to that point and keep the conversation as a record.",
  ],
  [
    "Project chats",
    "Every project keeps its chats in a folder, one markdown log per conversation, searchable and renameable.",
  ],
  [
    "Isolated worktrees",
    "Open a repo and Typecode works on its own branch in a real worktree. Your checkout stays untouched, and only passing work is committed.",
  ],
];

/** The loop, spelled out — no animation, just the sequence. */
const STEPS: [string, string, string][] = [
  [
    "01",
    "You describe the work",
    "One sentence at the prompt, the way you would ask someone sitting next to you.",
  ],
  [
    "02",
    "It writes the files",
    "Typecode reads the project, makes the change and runs the checks against what it produced.",
  ],
  [
    "03",
    "It commits what passes",
    "Work that holds up goes in as a real commit. Work that does not stops before the branch.",
  ],
];

/** One statement, one matrix, one paragraph. `flip` puts the panel on the right. */
function Band({
  panel,
  statement,
  flip = false,
  children,
}: {
  panel: ReactNode;
  statement: string;
  flip?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={styles.band}>
      <div className="wrap">
        <div className={`${styles.bandGrid}${flip ? ` ${styles.bandGridR}` : ""}`}>
          <div className={`${styles.bandPanel}${flip ? ` ${styles.bandPanelR}` : ""}`}>{panel}</div>

          <div className={styles.bandCopy}>
            <h2 className={styles.statement}>{statement}</h2>

            <div className={styles.bandFoot}>
              <p className={styles.lede}>{children}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <Nav />
      <main className={styles.page}>
        <section className={styles.hero}>
          <div className="wrap">
            <div className={styles.heroGrid}>
              <div>
                <h1 className={styles.title}>
                  AI that runs on your machine
                  <br />
                  Completely on your terms
                </h1>

                <div className={styles.heroFoot}>
                  <p className={styles.lede}>
                    ptype makes software that keeps your work, your model and your data on hardware
                    you own. Typecode, the first product, files a request, writes real files, verifies
                    them and commits what passes.
                  </p>
                </div>
              </div>

              <PipMatrix />
            </div>
          </div>
        </section>

        <Band panel={<LockMatrix />} statement="Your data remains yours">
          Typecode does the work on the machine in front of you. The model, the files it touches and
          the record of what changed all stay on your disk, in folders you can open, back up or hand
          to someone else. Local is the default. If you point it at a hosted model, that provider
          sees the prompts you send it — nothing else.
        </Band>

        <Band panel={<TerminalMatrix />} statement="You type and it does" flip>
          A sentence at the prompt is an instruction to act: read the project, make the change, run
          the checks. What comes back is work that has already happened, not a plan for it.
        </Band>

        <section className={styles.steps}>
          <div className="wrap">
            <h2 className={styles.statement}>How it works</h2>

            <ol className={styles.stepList}>
              {STEPS.map(([num, title, body]) => (
                <li key={num} className={styles.step}>
                  <span className={styles.stepNum}>{num}</span>
                  <h3 className={styles.stepTitle}>{title}</h3>
                  <p className={styles.stepBody}>{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className={styles.features} id="features">
          <div className="wrap">
            <h2 className={styles.statement}>New in Typecode 4</h2>
            <p className={styles.compareLede}>
              The work is not only faster. It is more verifiable, more reversible and easier to
              connect to the tools you already use.
            </p>

            <div className={styles.featureGrid}>
              {NEW_FEATURES.map(([title, body]) => (
                <article className={styles.feature} key={title}>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.compare} id="compare">
          <div className="wrap">
            <h2 className={styles.statement}>How it compares</h2>
            <p className={styles.compareLede}>
              Cursor is the comparison most people already know: an AI editor. The difference is
              where the model and the work sit, and what has to be true before a step counts as
              finished.
            </p>

            <div className={styles.compareTableWrap}>
              <table className={styles.compareTable}>
                <thead>
                  <tr>
                    <th scope="col" className={styles.compareBlank}>
                      <span className={styles.vh}>Aspect</span>
                    </th>
                    <th scope="col">Typecode</th>
                    <th scope="col">Cursor</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE.map((row) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      <td className={styles.compareUs} data-label="Typecode">
                        {row.typecode}
                      </td>
                      <td data-label="Cursor">{row.cursor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className={styles.compareFoot}>
              Cursor is a trademark of Anysphere, Inc. Compared as of November 2026. If you want an
              editor with AI inside it, Cursor is good. Typecode is for the work you would rather
              not hand to someone else&apos;s server.{" "}
              <a href="/typecode">See what Typecode does</a>
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
