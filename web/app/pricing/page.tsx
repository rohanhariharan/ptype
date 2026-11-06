import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import styles from "./pricing.module.css";

export const metadata: Metadata = {
  title: "ptype Pricing",
  description:
    "Typecode is free for one person on one machine. Spark and Pro are in the build today and not yet on sale. Everything that runs locally stays free.",
  alternates: { canonical: "/pricing" },
  robots: { index: true, follow: true },
};

const PLANS: {
  name: string;
  price: string;
  cadence: string;
  state: string;
  body: string;
}[] = [
  {
    name: "Free",
    price: "$0",
    cadence: "forever",
    state: "Available now",
    body: "The whole application, on your machine, with your own model. This is the plan you can install today.",
  },
  {
    name: "Spark",
    price: "$5",
    cadence: "a month, or $50 a year",
    state: "In the build, not on sale",
    body: "For one person who uses Typecode every day: twenty Pips, priority runs, early builds, hosted models when a local one will not do, and the licence to use it at work.",
  },
  {
    name: "Pro",
    price: "$20",
    cadence: "a month, or $200 a year",
    state: "In the build, not on sale",
    body: "For professional use across several machines: a hundred Pips, cross-device sync and backup, more hosted capacity for the long jobs, and the licence to use it at work.",
  },
];

const INCLUDED: [string, string][] = [
  [
    "Desktop app",
    "Native builds for macOS on Apple silicon and Intel, Windows x64, and Linux on x64 and arm64.",
  ],
  [
    "Projects and requests",
    "A sentence becomes a project, a set of steps and a run you can watch.",
  ],
  [
    "Verification",
    "Work is not finished until the checks pass. Only a passing step is committed.",
  ],
  [
    "Workforce",
    "Five Pips, four role presets and twelve specialist plugins, plus background jobs and one control to stop them.",
  ],
  [
    "Memory and research",
    "Markdown notes with per-agent access levels, local search with citations, web and academic search, and sourced reports.",
  ],
  [
    "Tachyon",
    "The agent mesh, its dependencies and the wire agents use to hand work over.",
  ],
  [
    "Connections",
    "MCP in both directions, the local HTTP API, live events and the Table.",
  ],
  [
    "Your model",
    "Ollama on your machine, any OpenAI compatible endpoint, or Anthropic. Switch per Pip.",
  ],
];

const CHANGES: [string, string, string, string][] = [
  ["Whole application", "Included", "Included", "Shipping"],
  ["Commercial use licence", "Not permitted", "Included with any paid plan", "By arrangement"],
  ["Cross-device sync and backup", "Not included", "Pro and above", "Planned"],
  ["Hosted models and cloud runs", "Not included", "Spark and above, metered", "Planned"],
  ["Guest access on your network", "Not included", "Team", "Planned"],
  ["Seats, roles and admin", "Not included", "Team", "Planned"],
  ["SSO, audit and policy controls", "Not included", "Enterprise", "Planned"],
];

export default function PricingPage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <header className={styles.hero}>
          <div className="wrap">
            <h1 className={styles.title}>Pricing</h1>
            <p className={styles.lede}>
              Everything that runs on your machine is free, and stays free. Paid plans pay for the
              parts that cost us something to run, and for the licence to use Typecode at work.
            </p>
          </div>
        </header>

        <section className={styles.section}>
          <div className="wrap">
            <ul className={styles.plans}>
              {PLANS.map((plan) => (
                <li key={plan.name} className={styles.plan}>
                  <p className={styles.planName}>{plan.name}</p>
                  <p className={styles.planPrice}>{plan.price}</p>
                  <p className={styles.planCadence}>{plan.cadence}</p>
                  <p className={styles.planState}>{plan.state}</p>
                  <p className={styles.planBody}>{plan.body}</p>
                </li>
              ))}
            </ul>

            <p className={styles.annual}>
              Annual plans are two months free: $50 a year for Spark, $200 a year for Pro.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>In every plan</h2>
            <p className={styles.sectionBody}>
              These are the parts that run on your computer, so they cost us nothing to serve. They
              are not a trial, they are not limited, and they are not going behind a paywall later.
            </p>

            <dl className={styles.included}>
              {INCLUDED.map(([term, body]) => (
                <div key={term} className={styles.includedItem}>
                  <dt>{term}</dt>
                  <dd>{body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>What paid plans add</h2>
            <p className={styles.sectionBody}>
              Nothing in this table is on sale yet. It is the shape of the paid product, and the
              state column says what exists.
            </p>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Feature</th>
                    <th scope="col">Free</th>
                    <th scope="col">Paid</th>
                    <th scope="col">State</th>
                  </tr>
                </thead>
                <tbody>
                  {CHANGES.map(([feature, free, paid, state]) => (
                    <tr key={feature}>
                      <th scope="row">{feature}</th>
                      <td>{free}</td>
                      <td>{paid}</td>
                      <td className={styles.stateCell}>{state}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>Larger teams</h2>

            <div className={styles.teams}>
              <div>
                <h3 className={styles.teamName}>Team</h3>
                <p className={styles.teamPrice}>$15 per seat a month, three seats minimum</p>
                <p className={styles.teamBody}>
                  For three to fifty people who share agents on one network. Guest access through
                  typecode.local, shared memory, team seats and admin, and a mesh across the machines
                  in the office.
                </p>
                <p className={styles.teamState}>Planned</p>
              </div>

              <div>
                <h3 className={styles.teamName}>Enterprise</h3>
                <p className={styles.teamPrice}>Annual contract, priced to the deployment</p>
                <p className={styles.teamBody}>
                  For fifty people and up. Company login, an audit record of everything the agents
                  did, policy controls, and an install inside your own network with support attached.
                </p>
                <p className={styles.teamState}>Planned</p>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>Nothing to buy yet</h2>
            <p className={styles.sectionBody}>
              Spark and Pro are in the build you can download today, and the engine already knows
              the plan prices. There is no checkout and nothing in the app is locked, so there is
              nothing to buy yet. If you already have a licence key, paste it in Settings → Licence
              key; it is checked on your machine. When paid plans go on sale, this page will say so
              and the checkout will be here.
            </p>
            <p className={styles.sectionBody}>
              Until then, using Typecode at work needs a licence written by hand. Write to{" "}
              <a className={styles.textLink} href="mailto:hello@ptype.app">
                hello@ptype.app
              </a>{" "}
              and describe what you want to do with it.
            </p>

            <p className={styles.links}>
              <a className={styles.primary} href="/downloads">
                Download Typecode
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
