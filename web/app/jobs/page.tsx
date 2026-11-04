import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { PixelIcon } from "@/components/PixelIcon";
import { FaIcon } from "@/components/FaIcon";
import ApplyModal from "@/components/ApplyModal";
import { TEAMS } from "@/lib/jobs";
import styles from "./jobs.module.css";

export const metadata: Metadata = {
  title: "ptype Jobs",
  description:
    "Open roles at ptype across research, technical, design and financial. Fifteen people at most, building software that runs on your machine.",
  alternates: { canonical: "/jobs" },
  openGraph: {
    title: "ptype Jobs",
    description:
      "Fifteen people at most, across four teams, building software that runs on your machine.",
    url: "https://ptype.app/jobs",
    siteName: "ptype",
    type: "website",
  },
  robots: { index: true, follow: true },
};

const HIRING: [string, string][] = [
  ["A 20 minute call", "We talk about the work you have done and the part you want to own."],
  ["A short task", "The same kind of work the role does, scoped to a few hours."],
  ["A decision within two weeks", "Either way, with a reason."],
];

export default function JobsPage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <header className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.title}>Jobs</h1>
            <p className={styles.lede}>
              ptype is a small company. Fifteen people at most, across four teams, with a small
              leadership group above them. Every role is unpaid and open to high school freshmen
              and above.
            </p>
          </div>
        </header>

        {TEAMS.map((team) => (
          <section className={styles.section} key={team.name}>
            <div className="wrap">
              <div className={styles.grid}>
                <div className={styles.team}>
                  <h2 className={styles.heading}>{team.name}</h2>
                  <p className={styles.note}>{team.note}</p>
                  <PixelIcon kind={team.id} size={48} className={styles.teamIcon} />
                </div>

                <ul className={styles.roles}>
                  {team.roles.map((role) => (
                    <li key={role.title}>
                      <div>
                        <h3 className={styles.roleTitle}>{role.title}</h3>
                        <p className={styles.roleBody}>{role.body}</p>
                      </div>
                      <div className={styles.side}>
                        <p className={styles.meta}>{role.meta}</p>
                        <ApplyModal
                          role={role.title}
                          team={team.name}
                          teamId={team.id}
                          className={styles.apply}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ))}

        <section className={styles.section}>
          <div className="wrap">
            <div className={styles.grid}>
              <div className={styles.team}>
                <h2 className={styles.heading}>How we hire</h2>
              </div>

              <div>
                <ul className={styles.steps}>
                  {HIRING.map(([title, body]) => (
                    <li key={title}>
                      <h3 className={styles.stepTitle}>{title}</h3>
                      <p className={styles.roleBody}>{body}</p>
                    </li>
                  ))}
                </ul>

                <p className={styles.foot}>
                  Send the role in the subject, a short note and the work you are proudest of. No
                  role that fits?{" "}
                  <a href="mailto:jobs@ptype.app">Write to jobs@ptype.app</a>.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.searchSection}>
          <div className="wrap">
            <a className={styles.searchCta} href="/job/search">
              <FaIcon name="search" size={20} className={styles.searchIcon} />
              <span className={styles.searchText}>Search for jobs at ptype AI</span>
              <span className={styles.searchGo}>Search</span>
            </a>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
