import Nav from "@/components/Nav";
import ScrollFX from "@/components/ScrollFX";
import Hero from "@/components/Hero";
import MotifIntro from "@/components/MotifIntro";
import AgentLoops from "@/components/AgentLoops";
import MemoryChat from "@/components/MemoryChat";

export default function Home() {
  return (
    <>
      <Nav />
      <ScrollFX />

      <main id="top">
        <Hero />

        <MotifIntro />

        <AgentLoops />

        <section className="memory" id="memory">
          <div className="wrap">
            <div className="memory-head" data-reveal>
              <span className="loop-kicker">memory</span>
              <h2>
                Locally served, <em>locally remembered.</em>
              </h2>
              <p>
                Pip’s memory is a locally stored vector database, not a chat log. Notes are embedded
                on your machine and kept as markdown files, and the index reindexes itself
                automatically whenever they change — so recall stays current and private.
              </p>
            </div>
            <MemoryChat />
          </div>
        </section>

        <footer className="foot">
          <div className="wrap">
            <span>© 2026 ptype · a local-first AI</span>
            <span>
              <a href="/downloads">Downloads</a> ·{" "}
              <a href="/docs">Docs</a> ·{" "}
              <a href="/foragents">For agents</a> ·{" "}
              <a href="https://legal.ptype.app">Legal</a> ·{" "}
              <a href="mailto:hello@ptype.app">Contact</a>
            </span>
          </div>
        </footer>
      </main>
    </>
  );
}
