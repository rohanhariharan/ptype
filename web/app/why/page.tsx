import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Why the desktop app is down — ptype",
  description:
    "The Typecode desktop app is withdrawn while the terminal version becomes the product. What changed, what happens to existing installs, and what comes next.",
  alternates: { canonical: "/why" },
};

export default function WhyPage() {
  return (
    <>
      <Nav minimal />

      <main className="docpage">
        <header className="dochead">
          <div className="wrap">
            <h1 className="doctitle">Why the desktop app is down</h1>
            <p className="doclede">
              Typecode runs in your terminal now. The desktop app is withdrawn, not abandoned.
            </p>
          </div>
        </header>

        <div className="docbody">
          <div className="wrap">
            <article className="prose">
              <h2 id="what-changed">What changed</h2>
              <p>
                The app wrapped the engine in a window, a sidebar and a second set of screens. The
                terminal version does the same work with one surface: you type, it acts, the work
                log shows what happened and the checks decide when a step is done. Fewer layers
                between you and the files, and far less to keep in step.
              </p>

              <h2 id="why-take-it-down">Why not ship both</h2>
              <p>
                Two surfaces mean two places to fix the same bug, and the app was the one falling
                behind. Rather than keep a download up for something we would not use ourselves, we
                took it down until it can be built on top of the new engine instead of beside it.
              </p>

              <h2 id="existing-installs">If you already installed it</h2>
              <p>
                Your projects, chats and the record of what changed are unchanged. They live in{" "}
                <code>~/ptype</code> and <code>~/.local/share/typecode/ptype.db</code>, outside the
                application, and the terminal version reads the same ones.
              </p>

              <h2 id="whats-next">What is next</h2>
              <p>
                A signed macOS install for the terminal version, then the app rebuilt on the same
                engine so both speak to the same state. Until then,{" "}
                <a href="/docs#install">install from source</a> or read{" "}
                <a href="/typecode">what Typecode does</a>.
              </p>
            </article>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
