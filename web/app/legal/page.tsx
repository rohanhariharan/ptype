import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "ptype Legal",
  description:
    "The ptype personal use licence, the terms for commercial use, and what the software does with your data.",
  alternates: { canonical: "/legal" },
  robots: { index: true, follow: true },
};

const INDEX: [string, string][] = [
  ["licence", "Licence"],
  ["commercial", "Commercial use"],
  ["privacy", "Privacy"],
  ["desktop-app", "The desktop app"],
  ["warranty", "Warranty"],
  ["contact", "Contact"],
];

export default function LegalPage() {
  return (
    <>
      <Nav />

      <main className="docpage">
        <header className="dochead">
          <div className="wrap">
            <h1 className="doctitle">Legal</h1>
            <p className="doclede">
              The licence proto Agent ships under, what that means if you use it at work, and what the
              software does with your data.
            </p>

            <ul className="docindex">
              {INDEX.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`}>{label}</a>
                </li>
              ))}
            </ul>
          </div>
        </header>

        <div className="docbody">
          <div className="wrap">
            <div className="prose">
              <h2 id="licence">Licence</h2>
              <p>
                ptype is released under the ptype Personal Use License, version 1.0. Copyright 2026
                Rohan Hariharan.
              </p>
              <p>
                You may use, copy and modify the software for personal, noncommercial purposes. You
                may share copies, modified or not, as long as this licence and the copyright notice
                travel with them and no one is charged for them.
              </p>
              <p>You may not:</p>
              <ul>
                <li>Use the software to make money, or as part of anything that makes money.</li>
                <li>Sell, rent, lease or sublicense it, or share it in exchange for anything.</li>
                <li>Relicense it on terms that would allow commercial use.</li>
                <li>Use the ptype name, logo or branding to endorse anything.</li>
              </ul>
              <p>
                Your rights end automatically if you break these terms. On termination you stop
                using and stop sharing the software.
              </p>

              <h2 id="commercial">Commercial use</h2>
              <p>
                Using proto Agent at work needs a separate licence. There is no checkout for one yet, so
                commercial licences are issued by hand: write to us and describe what you want to do
                with it. A key is checked on your machine, with no account and no phone home.
              </p>
              <p>
                The free download is personal use only. Nothing in the software enforces that today;
                the licence is the whole of it, and we would rather keep it that way than put a lock
                in a program that runs on your own machine.
              </p>

              <h2 id="privacy">Privacy</h2>
              <p>
                proto Agent runs on your computer. There is no account, no sign in, and no telemetry: it
                does not report what you do, what you build or how often you open it.
              </p>
              <p>Four things can leave the machine, and only when you ask for them:</p>
              <ul>
                <li>
                  Your model provider receives the prompts and context you send it. That is the
                  model you chose, not us.
                </li>
                <li>Web search sends the query you typed.</li>
                <li>Academic search sends its query to OpenAlex or Crossref.</li>
                <li>A hosted model provider receives the prompt you sent it — nothing else.</li>
              </ul>
              <p>
                The engine serves a local API on port 8787 with no authentication, because it is
                meant to be reachable only from the machine it runs on. Do not forward that port.
              </p>
              <p>
                This website is static. It sets no cookies for advertising or analytics, and the
                theme you pick is stored in your own browser.
              </p>

              <h2 id="desktop-app">The desktop app</h2>
              <p>
                The desktop application is withdrawn while the terminal version becomes the product.
                If you installed it, nothing on your disk was deleted with it: projects stay in{" "}
                <code>~/ptype</code>, the record stays in{" "}
                <code>~/.local/share/ptype/ptype.db</code>, and the terminal version reads the same
                ones.
              </p>

              <h2 id="warranty">Warranty</h2>
              <p>
                The software is provided as is, without warranty of any kind. The author is not
                liable for any claim, damage or other liability arising from it or from its use.
                Keep your own backups. proto Agent writes real files, so treat a new project as untrusted
                until you have checked the result.
              </p>

              <h2 id="contact">Contact</h2>
              <p>
                Licensing, security reports and anything else legal:{" "}
                <a href="mailto:hello@ptype.app">hello@ptype.app</a>.
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
