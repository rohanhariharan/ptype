import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import PlatformIcon from "@/components/PlatformIcon";
import TypecodeIcon from "@/components/TypecodeIcon";
import TypecodePillars from "@/components/TypecodePillars";
import styles from "./typecode.module.css";

export const metadata: Metadata = {
  title: "Typecode — ptype",
  description:
    "Typecode is a coding agent that lives in your terminal. You type, it reads the project, makes the change, runs the checks against what it produced, and tells you what it could not vouch for.",
  alternates: { canonical: "/typecode" },
  openGraph: {
    title: "Typecode — ptype",
    description:
      "A coding agent in your terminal. It does the work, runs the checks, and says what it could not verify.",
    url: "https://ptype.app/typecode",
    siteName: "ptype",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function TypecodePage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <section className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.srOnly}>Typecode</h1>
            <TypecodeIcon />

            <p className={styles.lede}>
              A coding agent that lives in your terminal. You type; it reads the project, makes the
              change, runs the checks against what it produced, and tells you what it could not
              vouch for.
            </p>

            <div className={styles.cta}>
              <a className={styles.primary} href="/docs#install">
                <PlatformIcon os="macos" size={16} />
                Get Typecode for macOS
              </a>
              <a className={styles.ghost} href="/docs">
                Read the docs
              </a>
            </div>

            <p className={styles.note}>
              Built from source until the signed install lands. The model and the files stay on your
              machine.
            </p>
          </div>
        </section>

        <section className={styles.pillars}>
          <div className="wrap">
            <TypecodePillars />
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
