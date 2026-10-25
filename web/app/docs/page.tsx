import type { Metadata } from "next";
import styles from "./docs.module.css";

export const metadata: Metadata = {
  title: "Docs · ptype",
  description:
    "How to run ptype: install, pick a model, connect agents over MCP, and use the Tachyon cross-agent ledger, the Table, plugins and billing.",
};

const SECTIONS: [string, string][] = [
  ["start", "Getting started"],
  ["models", "Models & MCP"],
  ["tachyon", "Tachyon & Interlink"],
  ["plugins", "Plugins & presets"],
];

export default function DocsPage() {
  return (
    <main id="top">
      <section className="section" style={{ paddingTop: 124 }}>
        <div className="wrap">
          <p className="kicker">Docs</p>
          <h2>
            Run ptype. <em>Local-first, every step.</em>
          </h2>
          <p className="body">
            Everything you need to install ptype, point it at a model, connect the agents you already
            use, and read the Tachyon ledger.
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
              <section id="start" className={styles.section}>
                <h3>Getting started</h3>
                <p>
                  Download a native build from <a href="/downloads">ptype.app/downloads</a> — macOS
                  (Apple silicon &amp; Intel) or Windows. Open it like any app; there&apos;s{" "}
                  <strong>no account, no telemetry, and no cloud</strong>.
                </p>
                <ul>
                  <li>
                    ptype ships a <strong>self-contained engine</strong> — you don&apos;t need Node,
                    Python, or anything else installed.
                  </li>
                  <li>
                    On first launch, tell ptype <strong>where the model should run</strong> (Ollama,
                    an OpenAI-compatible endpoint, or Anthropic). If Ollama is already running, it
                    just works.
                  </li>
                  <li>
                    Then make a <strong>project</strong>: say what you want and ptype files it into
                    requests. Run a request and a real agent writes files, tests them, and commits to
                    git — inside a folder on your disk.
                  </li>
                </ul>
                <p>
                  Your files, agents and history never leave the machine. Everything you run is
                  visible in the <strong>Timeline</strong>.
                </p>
              </section>

              <section id="models" className={styles.section}>
                <h3>Models &amp; MCP</h3>
                <p>ptype speaks three model backends — configure them in Settings → Models:</p>
                <ul>
                  <li>
                    <strong>Ollama</strong> — local, the default (<span className={styles.k}>http://localhost:11434</span>).
                  </li>
                  <li>
                    <strong>OpenAI-compatible</strong> — any base URL plus a key.
                  </li>
                  <li>
                    <strong>Anthropic</strong> — a Claude key, used directly.
                  </li>
                </ul>
                <p>
                  Each Pip can run a different model and job, so one team can build, test and plan
                  with whatever fits.
                </p>
                <p>
                  ptype also <strong>exposes an MCP server</strong> (JSON-RPC 2.0 over HTTP) so the
                  agents you already use can drive it — opencode, Claude Code, Codex, or anything
                  that speaks MCP:
                </p>
                <pre className={styles.code}>{`// add to your MCP client config
{
  "mcpServers": {
    "ptype": { "url": "http://localhost:8787/mcp" }
  }
}`}</pre>
                <p>Available tools:</p>
                <ul>
                  <li>
                    <span className={styles.k}>list_projects</span>,{" "}
                    <span className={styles.k}>create_project</span>
                  </li>
                  <li>
                    <span className={styles.k}>list_requests</span>,{" "}
                    <span className={styles.k}>create_request</span>
                  </li>
                  <li>
                    <span className={styles.k}>run_task</span> — run the agent on a request
                  </li>
                  <li>
                    <span className={styles.k}>timeline</span>, <span className={styles.k}>ask</span>,{" "}
                    <span className={styles.k}>diagnostics</span>,{" "}
                    <span className={styles.k}>get_provider</span>
                  </li>
                </ul>
              </section>

              <section id="tachyon" className={styles.section}>
                <h3>Tachyon &amp; Interlink</h3>
                <p>
                  <strong>Tachyon</strong> is the cross-agent view: <em>every agent, one ledger</em>.
                  Agents from the tools you use connect over MCP and report into the same ledger your
                  local pips and background runs write to.
                </p>
                <ul>
                  <li>
                    <strong>Providers</strong> — each connected agent. Only vendors actually connected
                    to the ledger show as active; nothing is inferred.
                  </li>
                  <li>
                    <strong>Working groups</strong> — when a run is deputed, the pips it staffs become
                    that provider&apos;s group, shown hanging off the provider.
                  </li>
                  <li>
                    <strong>Handoffs</strong> — work moving from one provider to another.
                  </li>
                </ul>
                <p>
                  <strong>The Table</strong> is a live key/value topic tree over the ledger — the door
                  for humans and the device, alongside the MCP verbs for agents. Read it over HTTP and
                  watch it on the event stream:
                </p>
                <pre className={styles.code}>{`GET /api/table                 → { cursor, topics[] }
GET /api/table?prefix=/tachyon/agents
GET /api/table/tachyon/agents/opencode/calls
GET /api/events                → SSE stream (watch)`}</pre>
                <p>
                  <strong>Interlink</strong> is the semantics under it: the ledger is the source of
                  truth, tasks and runs are projections of it, events are append-only and resume by
                  cursor, and MCP is the transport. Local-first — the engine keeps working offline.
                </p>
              </section>

              <section id="plugins" className={styles.section}>
                <h3>Plugins, presets &amp; billing</h3>
                <ul>
                  <li>
                    <strong>Pips</strong> — standing agents with a name, colour, model and job. You
                    depute them per run; up to 5 on Base.
                  </li>
                  <li>
                    <strong>Presets</strong> — reusable job prompts you assign to a Pip (builder,
                    tester, planner…).
                  </li>
                  <li>
                    <strong>Plugins</strong> — install and enable plugins that add working guidance to
                    your workers, across build, quality, docs, git, data, integration and product.
                  </li>
                </ul>
                <p>
                  ptype is free. Plugins and presets are part of the app — no account, no plan,
                  no license key.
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
