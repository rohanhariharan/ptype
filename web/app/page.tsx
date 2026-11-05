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
          to someone else.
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
        <section className={styles.jobs} id="jobs">
          <div className="wrap">
            <div className={styles.jobsGrid}>
              <h2 className={styles.statement}>Work with us</h2>

              <div className={styles.jobsCopy}>
                <p className={styles.lede}>
                  ptype is a small team building software that runs on the machine in front of
                  you. We are fifteen people at most, across research, technical, design and
                  financial.
                </p>
                <p className={styles.jobsLine}>
                  If you have shipped a desktop application, worked on local models, or built
                  developer tools people keep open all day, look at the open roles.
                </p>
                <p className={styles.jobsMail}>
                  <a className={styles.jobsLink} href="/jobs">
                    See open roles
                  </a>
                  <a className={styles.jobsLink} href="mailto:jobs@ptype.app">
                    jobs@ptype.app
                  </a>
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
