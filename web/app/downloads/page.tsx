import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Downloads from "./Downloads";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "ptype Downloads",
  description:
    "Download Typecode for macOS, Windows and Linux. One line installer or a native build, with no account and nothing to install first.",
  alternates: { canonical: "/downloads" },
  robots: { index: true, follow: true },
};

const PLATFORMS: [string, string][] = [
  ["macOS", "12 or newer, on Apple silicon or Intel."],
  ["Windows", "10 or newer, on x64."],
  ["Linux", "x64 or arm64, packaged for Debian based systems."],
];

export default function DownloadsPage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <header className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.title}>Downloads</h1>
            <p className={styles.lede}>
              Native builds for macOS, Windows and Linux. The app carries its own engine, so there
              is no runtime, no server and no other package to install first.
            </p>
          </div>
        </header>

        <div className="wrap">
          <Downloads />
        </div>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>What you need</h2>

            <dl className={styles.platforms}>
              {PLATFORMS.map(([name, body]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{body}</dd>
                </div>
              ))}
            </dl>

            <p className={styles.body}>
              Typecode does not ship a model. On first launch it starts with Ollama on this
              machine. If there is no local model, it offers a free hosted one you can switch away
              from at any time.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>After the install</h2>
            <p className={styles.body}>
              There is no account and no sign in. The app opens on a conversation, and a project
              only exists once you ask for work. Everything it writes lands on your disk, in{" "}
              <code className={styles.code}>~/ptype/</code>.
            </p>

            <p className={styles.links}>
              <a className={styles.primary} href="/docs">
                Read the docs
              </a>
              <a className={styles.ghost} href="/legal">
                Read the licence
              </a>
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
