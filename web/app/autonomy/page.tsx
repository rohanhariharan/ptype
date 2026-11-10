import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import AutonomyMatrix from "@/components/AutonomyMatrix";
import AutonomyDemo from "@/components/AutonomyDemo";
import styles from "./autonomy.module.css";

export const metadata: Metadata = {
  title: "ptype Autonomy",
  description:
    "Typecode can keep working after the first turn. Three modes, a policy you write, and a loop that stops when the work is done.",
  alternates: { canonical: "/autonomy" },
  openGraph: {
    title: "ptype Autonomy",
    description:
      "Typecode writes the next prompt, runs it, and goes again until your policy says stop.",
    url: "https://ptype.app/autonomy",
    siteName: "ptype",
    type: "website",
  },
  robots: { index: true, follow: true },
};

const FEATURES: [string, string][] = [
  [
    "Three modes",
    "One turn at a time, a prompt written for you, or a prompt that sends itself.",
  ],
  [
    "A policy, not a guess",
    "Six answers set what may be picked up, what counts as done, and how the loop reacts.",
  ],
  [
    "Failures steer the loop",
    "A failed check or a blocked task goes into the next prompt, so the work moves toward the goal instead of repeating.",
  ],
  [
    "A real stop condition",
    "The loop ends on the completion marker, when the tasks are done, after eight automatic steps, or on a repeated failure.",
  ],
  [
    "You can still stop it",
    "Escape twice ends the turn, and the transcript keeps a quiet stopped rule where it happened.",
  ],
  [
    "Fixed or written",
    "The next prompt can come from the six scenario prompts in the policy or from a smaller writer model.",
  ],
];

const MODES: [string, string][] = [
  [
    "Agent loop",
    "One turn at a time. Typecode answers, files nothing extra, and stops.",
  ],
  [
    "Semi-autonomous",
    "Typecode writes the next prompt. You read it and press send.",
  ],
  [
    "Self prompting",
    "Typecode writes the prompt and sends it itself, until the policy says stop.",
  ],
];

export default function AutonomyPage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <section className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.title}>Autonomy</h1>
            <p className={styles.lede}>
              Typecode can keep working after the first turn. Pick a mode, give it a policy, and it
              writes the next prompt, runs it, and goes again. You decide when it stops.
            </p>
          </div>
        </section>

        <div className={`wrap ${styles.panelWrap}`}>
          <AutonomyMatrix />
        </div>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>What it does</h2>

            <ul className={styles.features}>
              {FEATURES.map(([title, body]) => (
                <li key={title}>
                  <h3 className={styles.featureTitle}>{title}</h3>
                  <p className={styles.featureBody}>{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>Pick a mode</h2>
            <p className={styles.sectionBody}>
              The robot in the prompt bar opens the three modes. Pick one, and the same turn runs
              again with a prompt written for the next step.
            </p>

            <ul className={styles.points}>
              {MODES.map(([title, body]) => (
                <li key={title}>
                  <h3 className={styles.pointTitle}>{title}</h3>
                  <p className={styles.pointBody}>{body}</p>
                </li>
              ))}
            </ul>

            <div className={styles.demoPanel}>
              <AutonomyDemo />
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>Policy</h2>
            <p className={styles.sectionBody}>
              A policy is six answers. They compile into one system contract that the agent carries
              for the whole run, plus one fixed prompt for each point in the loop: continue, error,
              question, complete, checkpoint and stuck.
            </p>

            <ul className={styles.points}>
              <li>
                <h3 className={styles.pointTitle}>What may start</h3>
                <p className={styles.pointBody}>
                  The open project, the next task only, or the tasks you have marked ready.
                </p>
              </li>
              <li>
                <h3 className={styles.pointTitle}>Where it stops</h3>
                <p className={styles.pointBody}>
                  Every task closed, every check passing, or a product that runs end to end. A
                  failed check that crosses your line pauses the loop.
                </p>
              </li>
              <li>
                <h3 className={styles.pointTitle}>When it gets stuck</h3>
                <p className={styles.pointBody}>
                  Ask and wait, replan once and retry, or close the run with what it learned.
                </p>
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.get}>
          <div className="wrap">
            <h2 className={styles.heading}>Get it</h2>
            <p className={styles.getBody}>
              Autonomy is part of Typecode. Builds for macOS, Windows and Linux, with the model and the
              files on your machine.
            </p>

            <p className={styles.links}>
              <a className={styles.primary} href="/downloads">
                Download Typecode
              </a>
              <a className={styles.ghost} href="/docs">
                Read the docs
              </a>
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
