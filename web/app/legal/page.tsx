import type { Metadata } from "next";
import styles from "../docs/docs.module.css";

export const metadata: Metadata = {
  title: "Legal · ptype",
  description:
    "ptype's legal documents in one place: Privacy Policy, Terms of Service, software license, acceptable use, and cookies.",
};

const SECTIONS: [string, string][] = [
  ["privacy", "Privacy Policy"],
  ["terms", "Terms of Service"],
  ["license", "Software License"],
  ["use", "Acceptable Use"],
  ["cookies", "Cookies & Website"],
  ["changes", "Changes & Contact"],
];

const UPDATED = "October 17, 2026";

export default function LegalPage() {
  return (
    <main id="top">
      <section className="section" style={{ paddingTop: 124 }}>
        <div className="wrap">
          <p className="kicker">Legal</p>
          <h2>
            Legal — <em>everything, in one place.</em>
          </h2>
          <p className="body">
            Privacy, terms and licensing for ptype. Last updated {UPDATED}.
          </p>

          <div className={styles.layout} style={{ marginTop: 40 }}>
            <nav className={styles.toc} aria-label="On this page">
              <span className={styles.tocTitle}>On this page</span>
              {SECTIONS.map(([id, label]) => (
                <a key={id} href={`#${id}`}>
                  {label}
                </a>
              ))}
            </nav>

            <div className={styles.content}>
              <section id="privacy" className={styles.section}>
                <h3>Privacy Policy</h3>
                <p>
                  ptype is <strong>local-first</strong>. The application runs on your machine, does
                  not require an account, and does not send us telemetry.
                </p>
                <p>
                  <strong>What stays on your machine.</strong> Your projects, requests, files, git
                  history, agent runs and the ledger are stored locally (under your user folder) and
                  are never transmitted to us.
                </p>
                <p>
                  <strong>Models.</strong> If you use a local model (for example Ollama), nothing
                  leaves your machine. If you configure a cloud model (an OpenAI-compatible endpoint
                  or Anthropic), the prompts and content you choose to send are transmitted directly
                  from your machine to that provider, under that provider&rsquo;s terms. ptype does
                  not proxy or store them.
                </p>
                <p>
                  <strong>Agent connections.</strong> Other agents connect to the local engine (by
                  default on <span className={styles.k}>localhost</span>) through MCP; nothing leaves
                  your machine unless you configure it to.
                </p>
                <p>
                  <strong>Website.</strong> We do not run advertising or cross-site trackers on
                  ptype.app.
                </p>
                <p>
                  <strong>Your rights.</strong> Because local data lives on your machine, deleting
                  the app and its data removes it. For data access, correction or deletion,
                  contact us. We comply with applicable law (for example GDPR and CCPA) and respond to
                  verified requests.
                </p>
                <p>
                  Contact: <a href="mailto:hello@ptype.app">hello@ptype.app</a>.
                </p>
              </section>

              <section id="terms" className={styles.section}>
                <h3>Terms of Service</h3>
                <p>
                  By downloading or using ptype you agree to these terms. If you do not agree, do not
                  use the software.
                </p>
                <ul>
                  <li>
                    <strong>License.</strong> ptype grants you a personal, non-exclusive,
                    non-transferable license to use the software, as described in the Software License
                    section below.
                  </li>
                  <li>
                    <strong>Your content.</strong> You keep all rights to the files, code and content
                    you create. We claim no ownership over it.
                  </li>
                  <li>
                    <strong>Acceptable use.</strong> Your use must comply with the Acceptable Use
                    section below.
                  </li>
                  <li>
                    <strong>Our marks.</strong> ptype, Tachyon, Interlink and their logos are ours.
                    These terms do not grant trademark rights.
                  </li>
                  <li>
                    <strong>Disclaimers.</strong> The software is provided &ldquo;as is&rdquo; and
                    without warranties of any kind, to the maximum extent permitted by law.
                  </li>
                  <li>
                    <strong>Limitation of liability.</strong> To the maximum extent permitted by law,
                    we are not liable for indirect, incidental or consequential damages, and our
                    total liability is limited to the amount you paid us in the twelve months before
                    the claim.
                  </li>
                  <li>
                    <strong>Termination.</strong> You may stop using ptype at any time. We may
                    suspend or end your access for breach of these terms.
                  </li>
                  <li>
                    <strong>Governing law.</strong> These terms are governed by the laws of
                    [Jurisdiction], without regard to conflict-of-laws rules.
                  </li>
                  <li>
                    <strong>Changes.</strong> We may update these terms; material changes are posted
                    here with a new date.
                  </li>
                </ul>
              </section>

              <section id="license" className={styles.section}>
                <h3>Software License</h3>
                <p>
                  The ptype application and its self-contained engine are licensed, not sold. Subject
                  to these terms, you may install and use the software on machines you control.
                </p>
                <ul>
                  <li>
                    <strong>ptype</strong> is free for personal use.
                  </li>
                  <li>
                    <strong>Restrictions.</strong> You may not resell, sublicense or redistribute the
                    software, or remove licensing or proprietary notices, except as
                    permitted by law.
                  </li>
                  <li>
                    <strong>Third-party components.</strong> The software includes open-source
                    components and model marks used to denote compatibility, each under its own
                    license and trademark. ptype is not affiliated with or endorsed by those owners.
                  </li>
                </ul>
              </section>



              <section id="use" className={styles.section}>
                <h3>Acceptable Use</h3>
                <p>You agree not to use ptype to:</p>
                <ul>
                  <li>break any law, or infringe the rights of others;</li>
                  <li>
                    attack, disrupt or gain unauthorised access to systems, or misuse third-party
                    services;
                  </li>
                  <li>
                    build or distribute malware, or content that is illegal, hateful or harmful.
                  </li>
                </ul>
                <p>
                  You are responsible for what the agents you run do on your machine and with your
                  accounts, and for complying with the terms of any model provider you connect.
                </p>
              </section>

              <section id="cookies" className={styles.section}>
                <h3>Cookies &amp; Website</h3>
                <p>
                  The ptype.app website does not use advertising or cross-site tracking cookies. Any
                  cookies are strictly functional. The site is served as static files; there is no
                  account and no server-side session.
                </p>
              </section>

              <section id="changes" className={styles.section}>
                <h3>Changes &amp; Contact</h3>
                <p>
                  We may update these documents from time to time. When we do, we&rsquo;ll revise the
                  date at the top. Questions about any of this? Email{" "}
                  <a href="mailto:hello@ptype.app">hello@ptype.app</a>.
                </p>
              </section>
            </div>
          </div>

          <p style={{ marginTop: 40 }}>
            <a className="btn btn-ghost" href="/">
              ← Back to ptype
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
