import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import PlatformIcon from "@/components/PlatformIcon";
import HomeSequence from "@/components/HomeSequence";
import GradientASCII from "@/components/reactbits/GradientASCII/GradientASCII";
import PillarCards from "@/components/PillarCards";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: "ptype AI",
  description:
    "ptype builds AI software that runs on hardware you own. Typecode, the first product, is a coding agent in your terminal: it reads the project, makes the change and says what it could not verify.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "ptype AI",
    description: "AI that runs on your machine. Completely on your terms.",
    url: "https://ptype.app",
    siteName: "ptype",
    type: "website",
  },
};

const STEPS: [string, string, string][] = [
  ["01", "You describe the work", "One sentence at the prompt, the way you would ask someone sitting next to you."],
  ["02", "It writes the files", "Typecode reads the project, makes the change, and runs the checks against what it produced."],
  ["03", "It says what it checked", "Tests, diagnostics, the page itself. What passed is stated plainly; what nobody checked is marked unverified."],
];

export default function Home() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <section className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.srOnly}>ptype — AI that runs on your machine</h1>

            <div className={styles.seq}>
              <HomeSequence />
            </div>

            <p className={styles.lede}>
              Software that runs on hardware you own. Typecode is a coding agent in your terminal:
              it reads the project, makes the change, and tells you what it could not verify.
            </p>

            <div className={styles.cta}>
              <a className={styles.primary} href="/docs#install">
                <PlatformIcon os="macos" size={16} />
                Get Typecode for macOS
              </a>
              <a className={styles.ghost} href="/typecode">
                See what it does
              </a>
            </div>

            <p className={styles.note}>The terminal build. The desktop app is down while it is rebuilt.</p>
          </div>
        </section>

        <section className={styles.band}>
          <div className={styles.bandBg} aria-hidden="true">
            <GradientASCII
              colors={["#e3eefb", "#c3d9f3", "#94b8e6", "#5f88c6", "#33568c"]}
              characters=" .:-=+*#%@"
              cellSize={6}
              density={1}
              glyphOpacity={1}
              gradientOpacity={0.95}
              glow={0.2}
              softness={0.18}
              speed={0.25}
              flow={0.3}
              flicker={0.06}
              grain={0.04}
              lightMode
              mouseInteraction
              dpr={1.5}
            />
          </div>

          <div className={`wrap ${styles.bandInner}`}>
            <h2 className={styles.statement}>Nothing leaves unless you point it there.</h2>
            <p className={styles.body}>
              A prompt stays on this machine unless you chose a hosted model. The files it writes
              are files you can open. The record of what changed is a folder you can copy, back up,
              or hand to someone else.
            </p>
          </div>
        </section>

        <section className={styles.cards}>
          <div className="wrap">
            <PillarCards />
          </div>
        </section>

        <section className={styles.steps}>
          <div className="wrap">
            <h2 className={styles.statement}>One turn, three parts.</h2>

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

        <section className={styles.close}>
          <div className="wrap">
            <h2 className={styles.closeTitle}>Start in the folder you are working in.</h2>
            <p className={styles.body}>
              One binary and the engine it starts. Point it at your own model, or none, and it tells
              you which one it used.
            </p>
            <div className={styles.cta}>
              <a className={styles.primary} href="/docs#install">
                <PlatformIcon os="macos" size={16} />
                Install Typecode
              </a>
              <a className={styles.ghost} href="/docs">
                Read the docs
              </a>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
