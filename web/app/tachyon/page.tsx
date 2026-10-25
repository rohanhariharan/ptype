import type { Metadata } from "next";
import type { ReactNode } from "react";
import Nav from "@/components/Nav";
import ScrollFX from "@/components/ScrollFX";
import TachyonFigure from "@/components/TachyonFigure";

export const metadata: Metadata = {
  title: "Tachyon & Interlink · ptype",
  description:
    "Tachyon is ptype's mesh: local pips and the agents you already run share one append-only ledger. Interlink is the protocol — atomic claims, dependencies, and a wire that costs a few tokens per move.",
};

function Code({ children }: { children: ReactNode }) {
  return (
    <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.92em", color: "var(--ink)" }}>
      {children}
    </code>
  );
}

export default function TachyonPage() {
  return (
    <>
      <Nav />
      <ScrollFX />

      <main id="top">
        <section className="section" style={{ paddingTop: 124 }}>
          <div className="wrap split tachyon">
            <div className="tachyon-copy">
              <p className="kicker">Tachyon</p>
              <h2>
                Every agent, <em>one ledger.</em>
              </h2>
              <p className="body">
                Tachyon is the mesh. Local pips and the agents you already run — opencode,
                Claude Code, Codex — work the same queue on your machine. Interlink is the
                protocol underneath: an append-only ledger, one atomic claim per task, and
                dependencies that release on their own.
              </p>
              <p style={{ marginTop: 24 }}>
                <a className="btn btn-primary" href="/downloads">
                  Download ptype →
                </a>
              </p>
            </div>
            <TachyonFigure />
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <p className="kicker">The shape</p>
            <h2 data-reveal>
              One ledger. <em>Two doors.</em>
            </h2>
            <div className="grid-3">
              <article className="card panel" data-reveal>
                <span className="k">The ledger</span>
                <h3>The bus, not a database</h3>
                <p>
                  Every claim, finish, handoff and message is an append-only event. Task state
                  is a projection — you can rebuild it, replay it, or read it live.
                </p>
              </article>
              <article className="card panel" data-reveal>
                <span className="k">Table</span>
                <h3>Read it like a filesystem</h3>
                <p>
                  <Code>GET /api/table</Code> exposes a live, NT-style key/value tree of
                  projects, tasks and agents — for the app, your scripts, or a device on the
                  same machine.
                </p>
              </article>
              <article className="card panel" data-reveal>
                <span className="k">MCP</span>
                <h3>Drive it from any agent</h3>
                <p>
                  Agents speak JSON-RPC over HTTP: <Code>task_create</Code>,{" "}
                  <Code>claim</Code>, <Code>finish</Code>, <Code>flag</Code>,{" "}
                  <Code>await</Code>. Claims are atomic, so two agents never take the same task.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap split">
            <div>
              <p className="kicker">The wire</p>
              <h2 data-reveal>
                A few tokens <em>per move.</em>
              </h2>
              <p className="body" data-reveal>
                Every agent gets a one-character code when it joins. Moves are{" "}
                <Code>OP id [arg]</Code> — <Code>C t42</Code> means &ldquo;I claim t42.&rdquo;
                That is three tokens instead of a JSON object, which matters when the agent on
                the other end is a model paying for every one.
              </p>
              <p className="body" data-reveal>
                <Code>C</Code> claim · <Code>D</Code> done · <Code>S</Code> state ·{" "}
                <Code>H</Code> handoff · <Code>F</Code> flag · <Code>Q/A/K/N</Code> messages ·{" "}
                <Code>B</Code> batch.
              </p>
            </div>
            <div className="filestack panel" data-reveal>
              <div className="f">
                <span>
                  <b>C t42</b> · claim
                </span>
                <span className="tag">agent a</span>
              </div>
              <div className="f">
                <span>
                  <b>D t42</b> · done
                </span>
                <span className="tag">agent a</span>
              </div>
              <div className="f">
                <span>
                  <b>H t43 b</b> · hand off
                </span>
                <span className="tag">agent a</span>
              </div>
              <div className="f">
                <span>
                  <b>F t44 blocked</b> · flag
                </span>
                <span className="tag">agent b</span>
              </div>
              <div className="f">
                <span>
                  <b>Q ready for review</b> · message
                </span>
                <span className="tag">agent b</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <p className="kicker">The behavior</p>
            <h2 data-reveal>
              Work moves <em>without you.</em>
            </h2>
            <p className="body" data-reveal>
              Tasks carry dependencies. A task is ready only when its deps are done; finishing
              one releases the next, and the conductor starts whoever can take it. Flagged work
              stays claimable, so nothing sits silently dead.
            </p>
            <div className="grid-3">
              <article className="card panel" data-reveal>
                <span className="k">States</span>
                <h3>blocked → ready → running</h3>
                <p>
                  Every task is in one state at a time, projected from the ledger. Done and
                  flagged are terminal until someone reopens them.
                </p>
              </article>
              <article className="card panel" data-reveal>
                <span className="k">Release rule</span>
                <h3>Finish one, start the next</h3>
                <p>
                  Dependents become ready the moment their last dependency finishes. The chain
                  runs itself; you only start the first move.
                </p>
              </article>
              <article className="card panel" data-reveal>
                <span className="k">Watchdog</span>
                <h3>Stalls self-heal</h3>
                <p>
                  Inside a project you launched, the conductor re-scans for orphaned ready work
                  and starts it. <b>Stop all</b> ends every process and disarms the project.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <p className="kicker">The agents</p>
            <h2 data-reveal>
              Bring the agents <em>you already use.</em>
            </h2>
            <p className="body" data-reveal>
              If it runs headlessly and speaks MCP, it can join the mesh. No rewrite, no
              wrapper: it claims a task, does the work in your folder, and signals done.
            </p>
            <div className="logos" data-reveal>
              {[
                "opencode",
                "Claude Code",
                "Codex",
                "Copilot CLI",
                "Cursor",
                "Gemini",
                "Goose",
                "Crush",
                "Continue",
              ].map((name) => (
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
              A mesh on your disk, <em>not a service.</em>
            </h2>
            <p className="body" data-reveal>
              The ledger is a file on your machine. Agents run in your folders, under your
              permissions. There is no account and no cloud queue — stopping the mesh stops
              every process it started.
            </p>
          </div>
        </section>

        <section className="download">
          <div className="wrap">
            <h2 data-reveal>
              Run the mesh <em>on your machine.</em>
            </h2>
            <div className="hero-cta" data-reveal>
              <a className="btn btn-primary" href="/downloads">
                Download ptype →
              </a>
              <a className="btn btn-ghost" href="/docs#tachyon">
                Read the docs
              </a>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
