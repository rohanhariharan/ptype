import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Search from "./Search";
import styles from "./search.module.css";

export const metadata: Metadata = {
  title: "ptype Job search",
  description:
    "Search open roles at ptype across research, technical, design and financial.",
  alternates: { canonical: "/job/search" },
  robots: { index: false, follow: true },
};

export default function JobSearchPage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <header className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.title}>Search jobs</h1>
            <p className={styles.lede}>
              Every open role, in one place. Search by team, title or skill.
            </p>
          </div>
        </header>

        <div className="wrap">
          <Search />
        </div>
      </main>

      <Footer />
    </>
  );
}
