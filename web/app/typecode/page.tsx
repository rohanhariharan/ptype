import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import TypecodeMatrix from "@/components/TypecodeMatrix";
import TachyonMatrix from "@/components/TachyonMatrix";
import styles from "./typecode.module.css";

export const metadata: Metadata = {
  title: "ptype Typecode",
  description:
    "Typecode is the all in one agentic harness and taskmaster from ptype AI. It files a request, writes the files, runs the checks and commits what passes, on your own machine.",
  alternates: { canonical: "/typecode" },
  openGraph: {
    title: "ptype Typecode",
    description:
      "The all in one agentic harness and taskmaster from ptype AI. It turns a sentence into finished work, on your own machine.",
    url: "https://ptype.app/typecode",
    siteName: "ptype",
    type: "website",
  },
  robots: { index: true, follow: true },
};

const FEATURES: [string, string][] = [
  [
    "Projects and requests",
    "Say what you want. Typecode files it into a project and breaks it into steps.",
  ],
  ["A verification gate", "Nothing counts as finished until a test actually passes."],
  ["Real history", "Every step that passes is committed to version control."],
  [
    "Checks that mean something",
    "Catches real errors in five languages before calling the work done.",
  ],
  ["Workbench", "File tree, editor, terminal and search in the same window."],
  ["Pips", "Five standing workers, each with a model and a job."],
  ["Memory", "Decisions saved as markdown files you can open and read."],
  ["Your own model", "Ollama on your machine, any OpenAI compatible endpoint, or Anthropic. Local is the default; a hosted model is opt-in."],
];

const PLANS: [string, string, string][] = [
  ["Free", "$0", "Available now. One person, one machine, your own model. Everything that runs locally is included."],
  ["Spark", "$5 a month", "In the build, not on sale. Twenty Pips, priority runs, early builds, hosted models and the licence to use it at work."],
  ["Pro", "$20 a month", "In the build, not on sale. A hundred Pips, sync and backup, hosted capacity and the licence to use it at work."],
];

export default function TypecodePage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <section className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.title}>Typecode</h1>
            <p className={styles.lede}>
              The all in one agentic harness and taskmaster from ptype AI. It turns a sentence into
              finished work: reads the project, writes the files, checks what it produced and commits
              what passes. The model and the files stay on your machine.
            </p>
          </div>
        </section>

        <div className={`wrap ${styles.panelWrap}`}>
          <TypecodeMatrix />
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
            <h2 className={styles.heading}>Tachyon</h2>
            <p className={styles.sectionBody}>
              The mesh under every project. Each worker is a node, so a task can wait for the step
              before it and then hand off by itself. You watch the whole thing move instead of
              wiring the sequence up by hand.
            </p>

            <ul className={styles.points}>
              <li>
                <h3 className={styles.pointTitle}>Mesh view</h3>
                <p className={styles.pointBody}>
                  Every agent in the project, what it is doing, and what moved between them.
                </p>
              </li>
              <li>
                <h3 className={styles.pointTitle}>Interlink</h3>
                <p className={styles.pointBody}>
                  A task declares what it depends on. It waits, then releases the moment the step
                  before it lands.
                </p>
              </li>
              <li>
                <h3 className={styles.pointTitle}>Wire protocol</h3>
                <p className={styles.pointBody}>
                  A small command language, so agents coordinate without spending a model call to
                  say hello.
                </p>
              </li>
            </ul>

            <div className={styles.meshPanel}>
              <TachyonMatrix />
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>typecode.local</h2>
            <p className={styles.sectionBody}>
              A guest opens typecode.local on the office Wi-Fi, enters a six character code, and
              talks to the agent running on your machine. No account, no cloud, and nothing leaves
              the network.
            </p>

            <ul className={styles.points}>
              <li>
                <h3 className={styles.pointTitle}>Chat only</h3>
                <p className={styles.pointBody}>
                  No filesystem tools, no project files, nothing but the conversation and the work
                  in front of it.
                </p>
              </li>
              <li>
                <h3 className={styles.pointTitle}>You hold the door</h3>
                <p className={styles.pointBody}>
                  The first join needs your approval. After that you can revoke anyone and rotate
                  the code whenever you like.
                </p>
              </li>
              <li>
                <h3 className={styles.pointTitle}>Your model does the work</h3>
                <p className={styles.pointBody}>
                  Guests spend tokens on your machine, not in our account. We host nothing.
                </p>
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>Plans</h2>

            <div className={styles.plans}>
              {PLANS.map(([name, price, note]) => (
                <div key={name}>
                  <p className={styles.planName}>{name}</p>
                  <p className={styles.planPrice}>{price}</p>
                  <p className={styles.planNote}>{note}</p>
                </div>
              ))}
            </div>

            <p className={styles.planFoot}>
              <a className={styles.textLink} href="/pricing">
                Compare plans
              </a>
            </p>
          </div>
        </section>

        <section className={styles.get}>
          <div className="wrap">
            <h2 className={styles.heading}>Get it</h2>
            <p className={styles.getBody}>
              Builds for macOS, Windows and Linux. The one line installer sets everything up, and
              first launch starts with Ollama on this machine before offering anything hosted.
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
