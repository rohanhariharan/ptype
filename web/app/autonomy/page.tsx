import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Autonomy — ptype",
  description:
    "Typecode's auto mode plans a turn and carries it out. This page moved: the agent now runs in your terminal.",
  alternates: { canonical: "/typecode" },
  robots: { index: true, follow: true },
};

export default function AutonomyPage() {
  return (
    <>
      <Nav minimal />

      <main className="docpage">
        <header className="dochead">
          <div className="wrap">
            <h1 className="doctitle">Autonomy</h1>
            <p className="doclede">
              The agent runs in your terminal now, and autonomy is one of its three modes.
            </p>
          </div>
        </header>

        <div className="docbody">
          <div className="wrap">
            <article className="prose">
              <h2 id="modes">Three modes</h2>
              <p>
                Press <code>ctrl+o</code> in a chat to switch between them. The mode decides what a
                turn is allowed to do, not how hard the model thinks.
              </p>
              <ul>
                <li>
                  <strong>Auto</strong> — plan the turn and carry it out, without stopping before
                  every file.
                </li>
                <li>
                  <strong>Build</strong> — the same work, but it asks before it touches the machine.
                </li>
                <li>
                  <strong>Plan</strong> — read and search freely; it cannot write or run anything.
                </li>
              </ul>

              <h2 id="where-it-ended">Where the old page went</h2>
              <p>
                The desktop application is withdrawn while the terminal version becomes the product,
                so the autonomy page that described its long-running prompt loop is gone with it.{" "}
                <a href="/why">Why?</a>
              </p>
              <p>
                What replaced it is smaller and more useful: an auto mode that finishes the turn it
                started, a step ceiling that exists only to stop a model that will not converge, and a
                question card when a decision is yours. <a href="/typecode">See Typecode</a>.
              </p>
            </article>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
