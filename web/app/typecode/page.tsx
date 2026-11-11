import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import TypecodeMatrix from "@/components/TypecodeMatrix";
import ThinkingScrolly from "@/components/ThinkingScrolly";
import styles from "./typecode.module.css";

export const metadata: Metadata = {
  title: "ptype Typecode 4",
  description:
    "Typecode 4 is the local-first agent harness from ptype. It files the work, plans the requests, runs real agents, says what it finds, verifies the result and commits what passes — on your own machine.",
  alternates: { canonical: "/typecode" },
  openGraph: {
    title: "ptype Typecode 4",
    description:
      "The local-first agent harness. It plans the work, runs the agents, verifies the result and commits what passes, on your own machine.",
    url: "https://ptype.app/typecode",
    siteName: "ptype",
    type: "website",
  },
  robots: { index: true, follow: true },
};

const FEATURES: [string, string][] = [
  [
    "A plan, not a prompt",
    "Say what you want. Typecode files it into a project, breaks the work into requests and keeps the order.",
  ],
  [
    "Open a repository",
    "Point it at a real checkout. It works in an isolated worktree and carries the repo's own test and build commands.",
  ],
  [
    "A verification gate",
    "Nothing counts as done until the tests, the language server and the visual checks pass.",
  ],
  [
    "Real history",
    "Every passing step is committed to real git history. Every message can be rewound to.",
  ],
  [
    "Workbench",
    "File tree, editor, terminal and search in the same window as the agent.",
  ],
  [
    "Memory",
    "Decisions saved as markdown files you can open, read and edit.",
  ],
  [
    "Background runs",
    "Start a chat that keeps working while you do something else. It runs detached and keeps its own transcript.",
  ],
  [
    "Skills",
    "Reusable working instructions, built in or written by you. Project rules travel with the code.",
  ],
  [
    "Your own model",
    "Ollama on this machine, any OpenAI-compatible endpoint, or Anthropic. Local is the default; hosted is opt-in.",
  ],
];

const PLANS: [string, string, string][] = [
  ["Free", "$0", "Available now. One person, one machine, your own model. Everything that runs locally is included."],
  ["Spark", "$5 a month", "In the build, not on sale. Priority runs, early builds, hosted models and the licence to use it at work."],
  ["Pro", "$20 a month", "In the build, not on sale. Sync and backup, hosted capacity and the licence to use it at work."],
];

const LOCAL: [string, string][] = [
  ["No account", "Install it and work. There is no login and no telemetry by default."],
  [
    "Your credentials",
    "Slack, Discord, webhooks and a read-only mailbox. It sends a summary only when you ask.",
  ],
  [
    "typecode.local",
    "A guest on your Wi-Fi joins with a six-character code. Chat only, approved by you, spending your model.",
  ],
];

export default function TypecodePage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <section className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.title}>
              Typecode <em className={styles.version}>4</em>
            </h1>
            <p className={styles.lede}>
              The local-first agent harness. Say what you want; it files the work, plans the steps,
              runs the agents, says what it finds, checks the result and commits what passes. The
              model and the files stay on your machine.
            </p>
          </div>
        </section>

        <ThinkingScrolly />

        <section className={styles.section}>
          <div className="wrap">
            <div className={styles.copy}>
              <h2 className={styles.heading}>The check is the finish line</h2>
              <p className={styles.sectionBody}>
                A run is not done because the model stopped. The tests, the language server and the
                visual checks decide. If a check fails, the agent sees the failure, fixes it and
                runs it again.
              </p>
              <p className={styles.sectionBody}>
                Only then does the step commit. That commit is real git history you can inspect,
                keep or rewind.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <div className={styles.copy}>
              <h2 className={styles.heading}>Plans finish</h2>
              <p className={styles.sectionBody}>
                A run ends when the work is done, not when a step counter runs out. A plan files
                each step as a request, runs them in order, and keeps working until every one is
                verified — or you stop it.
              </p>
              <p className={styles.sectionBody}>
                The checks are the endpoint: tests, language-server diagnostics, and the page at 390
                and 1440.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <div className={styles.copy}>
              <h2 className={styles.heading}>Surface</h2>
              <p className={styles.sectionBody}>
                Surface is a tab the agent opens for the work: code, markdown, a terminal or a
                browser. It is the file, not a screenshot. Markdown is the editor — click and type,
                and the agent's writes land live with a caret on the words it changed.
              </p>
              <p className={styles.sectionBody}>
                Code saves back to the same file. Select a paragraph and ask for a rewrite in place.
                When the run is done, the surface is already the place you read it.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <div className={styles.copy}>
              <h2 className={styles.heading}>Connectors</h2>
              <p className={styles.sectionBody}>
                Finished and failed runs can post to Slack, Discord or any HTTPS webhook. The agent
                can send a summary when you ask it to.
              </p>
              <p className={styles.sectionBody}>
                Email works both ways through your own server: send over SMTP, and read a Gmail
                mailbox over IMAP without changing it. Credentials stay on this machine. No bot
                account, no relay.
              </p>
            </div>
          </div>
        </section>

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
              Every agent is a node. A request can wait for the step before it and release the
              moment it lands. You watch the mesh move instead of wiring the sequence up by hand.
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
          </div>
        </section>

        <section className={styles.section}>
          <div className={`wrap ${styles.split}`}>
            <div className={styles.copy}>
              <h2 className={styles.heading}>On your machine</h2>
              <p className={styles.sectionBody}>
                The engine, the model, the files and the record stay local. Ollama on this machine,
                any OpenAI-compatible endpoint, or Anthropic — one choice per worker.
              </p>
            </div>

            <ul className={styles.localList}>
              {LOCAL.map(([title, body]) => (
                <li key={title} className={styles.localItem}>
                  <h3 className={styles.localTitle}>{title}</h3>
                  <p className={styles.localBody}>{body}</p>
                </li>
              ))}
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
                Download Typecode 4
              </a>
              <a className={styles.ghost} href="/docs">
                Read the docs
              </a>
            </p>
          </div>
        </section>

        <div className={`wrap ${styles.panelWrapBottom}`}>
          <TypecodeMatrix />
        </div>
      </main>

      <Footer />
    </>
  );
}
