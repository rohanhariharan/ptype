import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "ptype Legal",
  description:
    "The MIT licence, the name and the mark, and what the software does with your data.",
  alternates: { canonical: "/legal" },
  robots: { index: true, follow: true },
};

const INDEX: [string, string][] = [
  ["licence", "Licence"],
  ["commercial", "The name"],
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
              The licence proto Engine ships under, what that means if you use it at work, and what the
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
              <p>ptype is released under the MIT licence. Copyright 2026 Rohan Hariharan.</p>
              <p>
                Use it at work, in a commercial product, in a client project. Fork it, ship it, sell
                something built with it. Keep the copyright notice and the licence text with any copy
                you distribute. There is nothing to buy, no key to enter and no account to make.
              </p>
              <p>The software comes as it is, with no warranty.</p>

              <h2 id="commercial">The name</h2>
              <p>
                The MIT licence covers the code. It does not grant the ptype or proto Engine names,
                the mark or the icon — please don&rsquo;t use them to suggest that a fork is ours.
              </p>

              <h2 id="privacy">Privacy</h2>
              <p>
                proto Engine runs on your computer. There is no account, no sign in, and no telemetry: it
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
                Keep your own backups. proto Engine writes real files, so treat a new project as untrusted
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
