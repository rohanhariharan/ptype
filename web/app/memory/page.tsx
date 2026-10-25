import type { Metadata } from "next";
import type { ReactNode } from "react";
import Nav from "@/components/Nav";
import ScrollFX from "@/components/ScrollFX";

export const metadata: Metadata = {
  title: "Memory · ptype",
  description:
    "ptype remembers your preferences, project facts and decisions — locally, in scopes you can see and edit, shared with every agent on the mesh over MCP.",
};

function Code({ children }: { children: ReactNode }) {
  return (
    <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.92em", color: "var(--ink)" }}>
      {children}
    </code>
  );
}

export default function MemoryPage() {
  return (
    <>
      <Nav />
      <ScrollFX />

      <main id="top">
        <section className="section" style={{ paddingTop: 124 }}>
          <div className="wrap split">
            <div>
              <p className="kicker">Memory</p>
              <h2>
                It remembers — <em>and you can see it.</em>
              </h2>
              <p className="body">
                ptype keeps what matters: your preferences, project facts and decisions. Every
                entry is local, scoped, and editable. No hidden profile, no silent scraping —
                just a store you can read, search and forget.
              </p>
              <p style={{ marginTop: 24 }}>
                <a className="btn btn-primary" href="/downloads">
                  Download ptype →
                </a>
              </p>
            </div>
            <div className="filestack panel" data-reveal>
              <div className="f">
                <span>prefers terse answers</span>
                <span className="tag">global</span>
              </div>
              <div className="f">
                <span>keeps the engine dependency-free</span>
                <span className="tag">project</span>
              </div>
              <div className="f">
                <span>good at refactors, weak on UI polish</span>
                <span className="tag">agent</span>
              </div>
              <div className="f">
                <span>chose a single SQLite file over a hosted vector database</span>
                <span className="tag">project</span>
              </div>
              <div className="f">
                <span>no telemetry, ever</span>
                <span className="tag">global</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <p className="kicker">The shape</p>
            <h2 data-reveal>
              Three scopes. <em>One store.</em>
            </h2>
            <div className="grid-3">
              <article className="card panel" data-reveal>
                <span className="k">Global</span>
                <h3>About you</h3>
                <p>
                  Preferences and standing facts that follow you across every project — how you
                  like answers, what you never want, the tools you trust.
                </p>
              </article>
              <article className="card panel" data-reveal>
                <span className="k">Project</span>
                <h3>About the work</h3>
                <p>
                  Decisions, constraints and context for one project: the licensing model, the
                  checkout choice, why a folder is laid out the way it is.
                </p>
              </article>
              <article className="card panel" data-reveal>
                <span className="k">Agent</span>
                <h3>About the worker</h3>
                <p>
                  Notes tied to one agent — what opencode is good at, what Claude needs spelled
                  out. Forgetting one scope never touches the others.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap split">
            <div>
              <p className="kicker">The sources</p>
              <h2 data-reveal>
                What feeds it — <em>and what doesn&rsquo;t.</em>
              </h2>
              <p className="body" data-reveal>
                Writes are explicit. Nothing is scraped behind your back: a memory arrives
                because you said &ldquo;remember this,&rdquo; or because an agent called{" "}
                <Code>memory_create</Code> and you can see it.
              </p>
              <p className="body" data-reveal>
                Read-only sources are indexed, not rewritten: project events from the ledger and
                workspace files chunked for retrieval. Toggle each source off and it stops
                feeding immediately.
              </p>
            </div>
            <div className="filestack panel" data-reveal>
              <div className="f">
                <span>Talk · &ldquo;remember this&rdquo;</span>
                <span className="tag">editable</span>
              </div>
              <div className="f">
                <span>Agent · memory_create</span>
                <span className="tag">editable</span>
              </div>
              <div className="f">
                <span>Project events · ledger</span>
                <span className="tag">read-only</span>
              </div>
              <div className="f">
                <span>Workspace files · RAG</span>
                <span className="tag">read-only</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <p className="kicker">The recall</p>
            <h2 data-reveal>
              Recall is <em>explained.</em>
            </h2>
            <p className="body" data-reveal>
              Retrieval is hybrid: keyword search plus local embeddings, ranked with recency and
              pinned entries. Ask why something came back and ptype shows the match — not a black
              box.
            </p>
            <div className="grid-3">
              <article className="card panel" data-reveal>
                <span className="k">Hybrid</span>
                <h3>Keyword + vectors</h3>
                <p>
                  Exact names and code still match; meaning finds the rest. If no embedding model
                  is available, keyword search keeps working.
                </p>
              </article>
              <article className="card panel" data-reveal>
                <span className="k">Local</span>
                <h3>Embeddings on your machine</h3>
                <p>
                  Vectors are produced by a local model through Ollama and stored in SQLite. Your
                  memory never goes to an embedding API.
                </p>
              </article>
              <article className="card panel" data-reveal>
                <span className="k">Ranked</span>
                <h3>Pins and recency</h3>
                <p>
                  Pin the facts that must always count. Recent and frequently used memories rise;
                  stale ones fall without being deleted.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <p className="kicker">The access</p>
            <h2 data-reveal>
              Any agent, <em>same memory.</em>
            </h2>
            <p className="body" data-reveal>
              Memory is built in and exposed over MCP, so the tools you already use read and
              write the same store — not a separate profile per agent.
            </p>
            <div className="logos" data-reveal>
              {["memory_create", "memory_read", "memory_write", "memory_delete"].map((name) => (
                <span className="chip" key={name}>
                  {name}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <p className="kicker">Local</p>
            <h2 data-reveal>
              Yours to inspect, <em>and yours to erase.</em>
            </h2>
            <p className="body" data-reveal>
              The store is a SQLite file on your disk. Export it as JSON, import it on another
              machine, or forget a single entry, a scope, or everything. There is no account to
              delete because there is no account.
            </p>
          </div>
        </section>

        <section className="download">
          <div className="wrap">
            <h2 data-reveal>
              An AI that <em>remembers the work.</em>
            </h2>
            <div className="hero-cta" data-reveal>
              <a className="btn btn-primary" href="/downloads">
                Download ptype →
              </a>
              <a className="btn btn-ghost" href="/docs">
                Read the docs
              </a>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
