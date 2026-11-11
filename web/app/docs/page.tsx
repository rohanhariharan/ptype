import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "ptype Docs",
  description:
    "The manual for Typecode and the ptype engine: install, projects, verification, agents, models, memory, MCP, Tachyon and local sharing.",
  alternates: { canonical: "/docs" },
  robots: { index: true, follow: true },
};

const INDEX: [string, string][] = [
  ["install", "Install"],
  ["first-run", "First run"],
  ["projects", "Projects and requests"],
  ["verification", "Verification"],
  ["agents", "Agents and background work"],
  ["skills", "Skills"],
  ["models", "Models"],
  ["memory", "Memory and search"],
  ["tachyon", "Tachyon"],
  ["local", "typecode.local"],
  ["api", "MCP and the API"],
  ["security", "Security"],
  ["plans", "Plans and licence"],
];

export default function DocsPage() {
  return (
    <>
      <Nav />

      <main className="docpage">
        <header className="dochead">
          <div className="wrap">
            <h1 className="doctitle">Docs</h1>
            <p className="doclede">
              The manual for Typecode and the engine underneath it. Everything here applies to the
              build you are running, on the machine you are running it on.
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
              <h2 id="install">Install</h2>
              <p>
                There is a one line installer, and there are plain builds for each platform. The
                installer clears the macOS warning for you, so there is no trip to System Settings.
              </p>
              <pre>
                <code>curl -fsSL https://ptype.app/install | sh</code>
              </pre>
              <p>On macOS you can also use Homebrew:</p>
              <pre>
                <code>brew install --cask ptype</code>
              </pre>
              <p>
                Builds exist for macOS on Intel and Apple silicon, Windows x64, and Linux on x64
                and arm64. The app carries its own engine, so there is no Node, Python or server to
                install first.
              </p>

              <h2 id="first-run">First run</h2>
              <p>
                On first launch Typecode starts with a model on this machine and shows what it
                found. If there is no local model, it offers a free hosted one without a card. Local
                is the default; a hosted provider only sees the prompts you send it.
              </p>
              <p>
                Nothing is created until you ask for work. Opening the app does not make a project,
                and talking to it does not either.
              </p>

              <h2 id="projects">Projects and requests</h2>
              <p>
                A request is a sentence you write. Typecode files it into a project, breaks it into
                steps, and starts a run. Every request needs somewhere to put the result, so it
                ends in a file or a folder inside the project.
              </p>
              <ul>
                <li>Every step is visible as it happens, with the files it touched.</li>
                <li>A failed run can be retried from where it stopped.</li>
                <li>The sidebar keeps the open requests for the project you are in.</li>
              </ul>

              <h2 id="verification">Verification</h2>
              <p>
                A written file is not a finished one. Before a step counts as done, Typecode runs the
                checks the project supports: compileall and pytest for Python, node --check for
                JavaScript, language server errors for everything else, and the final verification gate.
              </p>
              <p>
                Work that fails those checks is not committed and is not copied into the project.
                Only a step that passes becomes a commit.
              </p>

              <h2 id="agents">Agents and background work</h2>
              <p>
                Work can keep running outside the current conversation. Background jobs continue
                while you use other parts of the app, and the local agent mesh can hand tasks
                between tools on this machine.
              </p>
              <ul>
                <li>One control pauses or stops everything that is running.</li>
                <li>You can start opencode, Claude Code or Codex on a project from inside Typecode.</li>
                <li>Specialist plugins add working guidance and capabilities to the agent.</li>
              </ul>

              <h2 id="skills">Skills</h2>
              <p>
                Skills are reusable working instructions. Typecode ships with a frontend skill
                (layout, type, motion, accessibility and visual QA) and a backend skill (API
                contracts, validation, data, auth, migrations, tests and observability). The worker
                loads the matching skill for a task; either surface can load another with
                <code>load_skill</code>.
              </p>
              <ul>
                <li>Add one in the Skills tab.</li>
                <li>Drop a markdown file with frontmatter into <code>~/.config/ptype/skills/</code>.</li>
                <li>Use <code>POST /api/skills</code> with a name, description, triggers and body.</li>
              </ul>

              <h2 id="models">Models</h2>
              <p>
                Any of these work, and you can switch between them per conversation:
              </p>
              <ul>
                <li>Ollama, running on your machine.</li>
                <li>Any endpoint that speaks the OpenAI API.</li>
                <li>Anthropic.</li>
              </ul>
              <p>
                A thinking depth slider runs from fast and cheap to slow and thorough. The context
                dial shows how much room is left before the model starts forgetting the top of the
                conversation.
              </p>

              <h3>Reply modes</h3>
              <p>
                Talk answers the question. Code works in the project. Plan produces the steps
                without running them. Explain walks through what it found. Research writes a
                sourced report to a file.
              </p>

              <h2 id="memory">Memory and search</h2>
              <p>
                Memory is a set of markdown files you can open and read. Notes are scoped to the
                whole machine, to one project, or to one agent. Each agent gets a level: read,
                read and write, or delete as well.
              </p>
              <p>
                Local search returns passages with the path and line they came from, so a claim can
                be checked rather than trusted. Web search and academic search go through
                OpenAlex and Crossref, and both need no key.
              </p>
              <p>
                Research mode writes one report with every source at the bottom, by default into{" "}
                <code>~/ptype/research/</code>. Reports can be sent to an Obsidian vault, or
                created as a Notion page with a local integration token.
              </p>

              <h2 id="tachyon">Tachyon</h2>
              <p>
                Tachyon is the mesh under a project. Every worker is a node on it, so a step can
                declare what it depends on and release the moment the step before it lands. The
                mesh view shows what each agent is doing and what moved between them.
              </p>
              <p>
                Agents coordinate over the wire, a small command language, so handing off work does
                not cost a model call.
              </p>

              <h2 id="local">typecode.local</h2>
              <p>
                Started from inside Typecode, typecode.local puts a guest room on your own network. A
                colleague opens it in a browser, enters a six character code, and talks to an agent
                running on your machine.
              </p>
              <ul>
                <li>The first join needs your approval, and you can revoke anyone after that.</li>
                <li>The code rotates on demand.</li>
                <li>Guests get the conversation and the agent&rsquo;s live actions, nothing else.</li>
                <li>No filesystem tools, no project files, no engine routes.</li>
              </ul>

              <h2 id="api">MCP and the API</h2>
              <p>
                The engine listens on your machine only. There is no cloud in the path.
              </p>
              <pre>
                <code>{`Base URL   http://localhost:8787
Health     http://localhost:8787/api/health
MCP        http://localhost:8787/mcp   (JSON-RPC 2.0 over HTTP)`}</code>
              </pre>
              <p>To let another agent drive Typecode, point its MCP client at the endpoint:</p>
              <pre>
                <code>{`{"mcpServers":{"ptype":{"url":"http://localhost:8787/mcp"}}}`}</code>
              </pre>
              <p>
                Typecode is also an MCP client, so outside tools and data sources can be attached to
                it. The Table is a live key and value feed for scripts, dashboards and devices.
              </p>
              <p>
                Data lives in <code>~/ptype/ptype.db</code>, and each project is a folder under{" "}
                <code>~/ptype/</code>.
              </p>

              <h2 id="security">Security</h2>
              <p>
                There is no account and no telemetry. Nothing leaves the machine unless you send it
                somewhere.
              </p>
              <ul>
                <li>Your model provider receives the prompts you send it.</li>
                <li>Web and academic search send the query you typed.</li>
                <li>A report leaves the machine when you export it to Notion.</li>
              </ul>
              <p>
                The local API has no authentication and allows any origin, because it is a trusted
                service on your own machine. Keep port 8787 off the network. If you need to reach
                Typecode from outside, use the sharing controls rather than opening the port.
              </p>

              <h2 id="plans">Plans and licence</h2>
              <p>
                Typecode is free for one person on one machine, and everything that runs locally is
                included. Spark at $5 a month and Pro at $20 a month are in the build, and neither
                can be bought yet. Team and Enterprise are planned. If you already have a licence
                key, paste it in Settings → Licence key; it is checked on your machine, with no
                account and no phone home.
              </p>
              <p>
                The free download is licensed for personal use only. Using it at work needs a
                separate licence, which is issued by hand until a checkout exists. Write to{" "}
                <a href="mailto:hello@ptype.app">hello@ptype.app</a> for that.
              </p>
              <p>
                The current plans are on <a href="/pricing">the pricing page</a>, and the full
                licence is on <a href="/legal">the legal page</a>.
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
