import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Downloads from "./Downloads";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Download Typecode 4 — ptype",
  description:
    "Typecode 4 for macOS, Windows and Linux. Native builds with no account, no runtime and nothing else to install first.",
  alternates: { canonical: "/downloads" },
  robots: { index: true, follow: true },
};

export default function DownloadsPage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <header className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.title}>Download Typecode 4</h1>
            <p className={styles.lede}>
              Typecode 4 runs on macOS, Windows and Linux. The app carries its own engine, so
              there is no runtime, no server and nothing else to install first.
            </p>
          </div>
        </header>

        <div className="wrap">
          <Downloads />
        </div>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>After the install</h2>

            <div className={styles.after}>
              <div>
                <h3 className={styles.afterTitle}>No account</h3>
                <p className={styles.afterBody}>Install it and work. There is no sign in.</p>
              </div>
              <div>
                <h3 className={styles.afterTitle}>On your disk</h3>
                <p className={styles.afterBody}>
                  Projects, files and the record live in <code className={styles.code}>~/ptype/</code>.
                </p>
              </div>
              <div>
                <h3 className={styles.afterTitle}>Your model</h3>
                <p className={styles.afterBody}>
                  Starts with Ollama on this machine. A hosted model is opt-in.
                </p>
              </div>
            </div>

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
