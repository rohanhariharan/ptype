import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "ptype For agents",
  description:
    "The machine reference for the proto Engine engine: the local MCP endpoint, the tool table, HTTP routes, workspace rules, research mode, language servers, memory and safety limits.",
  alternates: { canonical: "/foragents" },
  robots: { index: true, follow: true },
};

const INDEX: [string, string][] = [
  ["endpoint", "Endpoint"],
  ["mcp", "MCP client"],
  ["tools", "Tools"],
  ["http", "HTTP routes"],
  ["workspace", "Workspace rules"],
  ["research", "Research mode"],
  ["lsp", "Language servers"],
  ["memory", "Memory"],
  ["safety", "Safety"],
  ["loop", "Minimal loop"],
];

const PROJECT_TOOLS: [string, string][] = [
  ["list_projects()", "Project ids, titles, briefs, progress and the git hash."],
  ["create_project(description)", "Creates a project and returns its id."],
  ["list_requests()", "Pending requests with state, title, project and result path."],
  ["create_request(title, result_path, project_id?)", "Files a request. The result path is required."],
  ["run_task(todo_id)", "Runs the full agent for a task. Long, and it writes files."],
];

const LEDGER_TOOLS: [string, string][] = [
  ["task_create(title, result_path, project_id?, depends_on?)", "Creates a task and reports whether it is blocked or ready."],
  ["task_claim(task_id, agent_id?)", "Claims a task atomically so two agents cannot take the same one."],
  ["task_await(task_id, timeout_ms?)", "Blocks until the task is ready, done or flagged."],
  ["task_finish(task_id, summary?)", "Marks it done and releases the tasks that depend on it."],
  ["task_flag(task_id, detail?)", "Flags it for handoff with a note."],
  ["ledger_query(project?, state?, agent?)", "Tasks with their interlink state."],
  ["ledger_events(since?, limit?)", "The append-only event log."],
  ["signal(wire | op+task+arg)", "One character ops: claim, done, state, handoff, flag, messages and batch."],
  ["roster()", "Agent codes and the op vocabulary."],
];

const COLLAB_TOOLS: [string, string][] = [
  ["send_message(text, to?, task_id?)", "A directed or broadcast message."],
  ["inbox(since?, mark_read?)", "Messages waiting for this agent."],
  ["await_message(from?, timeout_ms?)", "Blocks for a reply."],
];

const DATA_TOOLS: [string, string][] = [
  ["ask(question)", "A grounded one shot answer."],
  ["web_search(query, limit?)", "Public web results, with DuckDuckGo and Bing RSS as the fallback. Snippets are untrusted, so cite the URL."],
  ["academic_search(query, limit?)", "Paper metadata and abstracts from OpenAlex, with Crossref as the fallback. Cite the DOI or URL."],
  ["timeline(limit?)", "Recent events."],
  ["get_provider()", "The active provider: kind, model and url."],
  ["diagnostics(path, project_id?)", "Real language server diagnostics."],
  ["memory_create(text, scope?, project_id?, kind?, file?)", "Writes a memory note."],
  ["memory_write(id, text?, kind?, pinned?, file?)", "Updates one."],
  ["memory_read(query?, scope?, project_id?, limit?)", "Reads or searches notes."],
  ["memory_delete(id)", "Removes one, at the level that allows it."],
];

const HTTP_ROUTES: [string, string][] = [
  ["GET /api/health", "Liveness and version."],
  ["GET /api/config, POST /api/config", "Read or change engine settings."],
  ["GET /api/models", "Everything the engine can reach."],
  ["GET/POST /api/integrations", "Attached tools and data sources."],
  ["POST /api/integrations/export", "Sends a report to a target and path."],
  ["GET/POST /api/runs", "List runs, or start one."],
  ["POST /api/runs/:id/stop", "Stop one run."],
  ["GET /api/threads/:todoId", "Every step and diff for a task."],
  ["POST /api/projects/open", "Open a real repo in an isolated worktree."],
  ["GET/POST /api/projects/:id/commands", "Detect the repo's own commands."],
  ["GET/POST/DELETE /api/projects/:id/serve, POST …/serve/stop", "Background dev server."],
  ["GET /api/servers", "Every managed dev server and its log."],
  ["POST /api/repos/inspect", "Repo branch, HEAD and detected commands."],
  ["GET/POST /api/skills, GET/PUT/DELETE /api/skills/:id", "Built-in and custom working skills."],
  ["GET /api/control", "What is running right now."],
  ["POST /api/control/pause|resume|stop-all", "The kill switch."],
  ["GET /api/events", "Server sent events, as work happens."],
  ["GET/POST /api/jobs", "Background jobs."],
  ["POST /api/jobs/:id/stop", "Stop one job."],
  ["GET/POST /api/mcps, PATCH/DELETE /api/mcps/:name", "MCP servers attached to proto Engine."],
  ["POST /api/mcps/reload", "Re-reads the MCP configuration."],
  ["GET/POST /api/lsp", "Language server inventory and ops."],
  ["GET /api/rag/status|graph", "Index state and the graph."],
  ["POST /api/rag/index|query|ask", "Index, search or answer from local files."],
  ["GET/POST /api/memory, GET/PUT /api/memory/levels", "Notes and per-agent levels."],
  ["GET /api/table, GET /api/table/:topic", "The live key and value feed."],
  ["GET /api/workspace/:projectId", "The project workspace."],
  ["GET /api/device/:key/snapshot", "State for the handheld device."],
  ["GET/POST /api/device/:key/projects", "Projects on the device."],
  ["POST /api/device/:key/requests", "Files a request. The result path is mandatory."],
  ["POST /api/device/:key/run", "Runs a task and blocks."],
];

const LSP: [string, string][] = [
  ["TypeScript and JavaScript", "typescript-language-server --stdio, then tsc --lsp --stdio"],
  ["Python", "pyright-langserver --stdio, then pylsp"],
  ["Go", "gopls"],
  ["Rust", "rust-analyzer"],
  ["C and C++", "clangd"],
];

function ToolTable({ rows }: { rows: [string, string][] }) {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Tool</th>
          <th scope="col">What it does</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, body]) => (
          <tr key={name}>
            <th scope="row">
              <code>{name}</code>
            </th>
            <td>{body}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function ForAgentsPage() {
  return (
    <>
      <Nav />

      <main className="docpage">
        <header className="dochead">
          <div className="wrap">
            <h1 className="doctitle">For agents</h1>
            <p className="doclede">
              The engine on the machine is also the API. A local HTTP service, an MCP server and a
              task ledger, so another agent can file work, run it and read the result instead of
              describing it.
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
            <div className="prose wide">
              <h2 id="endpoint">Endpoint</h2>
              <pre>
                <code>{`Engine     http://localhost:8787
Health     GET /api/health
MCP        POST http://localhost:8787/mcp   (alias /api/mcp)
Protocol   MCP JSON-RPC 2.0, 2024-11-05
Projects   ~/ptype/<project-slug>/
Database   ~/.local/share/ptype/ptype.db
Config     ~/.config/ptype/  (settings, skills, MCP servers)
Auth       none. CORS: *
`}</code>
              </pre>
              <p>
                Capture the <code>mcp-session-id</code> response header from initialize and send it
                on every later call. The service listens on loopback only and trusts anything that
                reaches it, so keep port 8787 off the network.
              </p>

              <h2 id="mcp">MCP client</h2>
              <p>Point any MCP client at the endpoint. The common shape:</p>
              <pre>
                <code>{`{
  "mcpServers": {
    "ptype": { "url": "http://localhost:8787/mcp" }
  }
}
`}</code>
              </pre>
              <p>From Claude Code, the same thing as one command:</p>
              <pre>
                <code>claude mcp add --transport http ptype http://localhost:8787/mcp</code>
              </pre>

              <h2 id="tools">Tools</h2>

              <h3>Projects and requests</h3>
              <ToolTable rows={PROJECT_TOOLS} />

              <h3>Ledger and Interlink</h3>
              <ToolTable rows={LEDGER_TOOLS} />

              <h3>Collaboration</h3>
              <ToolTable rows={COLLAB_TOOLS} />

              <h3>Intelligence, files and memory</h3>
              <ToolTable rows={DATA_TOOLS} />

              <h2 id="http">HTTP routes</h2>
              <p>The same surface over plain HTTP, with server sent events for live work.</p>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Route</th>
                    <th scope="col">What it does</th>
                  </tr>
                </thead>
                <tbody>
                  {HTTP_ROUTES.map(([route, body]) => (
                    <tr key={route}>
                      <th scope="row">
                        <code>{route}</code>
                      </th>
                      <td>{body}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h2 id="workspace">Workspace rules</h2>
              <ul>
                <li>
                  A new project lives at <code>~/ptype/&lt;project-slug&gt;/</code>. An opened
                  repository gets an isolated worktree at{" "}
                  <code>~/ptype/repos/&lt;repo&gt;-&lt;hash&gt;</code> on a{" "}
                  <code>ptype/&lt;slug&gt;</code> branch; the original checkout is untouched.
                </li>
                <li>
                  Commands are detected from the repo itself (npm/pnpm/yarn/bun, Cargo, Go, Python,
                  Make, just, Gradle/Maven) and stored per project as install/test/build/lint/dev.
                </li>
                <li>
                  A request needs a <code>result_path</code>, and it is separate from the workspace.
                </li>
                <li>
                  File tools are confined to the workspace. The shell starts there, but it is a
                  real shell and can reach the rest of the machine.
                </li>
                <li>
                  <code>run</code> is a full shell in the workspace: pipes, <code>&amp;&amp;</code>,
                  package managers, git, builds and tests work. The default timeout is 120 seconds.
                  A few irreversible system commands (sudo, <code>rm -rf /</code>, disk erase,
                  shutdown) are blocked.
                </li>
                <li>
                  The gate runs the repository's own test command first. Without one, the Python
                  gate is <code>python3 -m compileall -q .</code> and <code>pytest -q</code> when a
                  tests folder exists; the JavaScript gate is <code>node --check</code>. Language
                  server errors also reject.
                </li>
                <li>Only a passing request is committed and copied to the result path.</li>
                <li>
                  A worker gets forty steps an attempt, five attempts and forty history entries by
                  default, tunable with <code>PTYPE_MAX_STEPS</code>,{" "}
                  <code>PTYPE_MAX_ATTEMPTS</code> and <code>PTYPE_HISTORY</code>. At the step
                  ceiling it saves a checkpoint; the next run resumes from it. Talk gets twelve
                  steps. Research gets twenty four, with a ten step search budget.
                </li>
                <li>
                  A dev server runs in the background through <code>serve</code>, not in{" "}
                  <code>run</code>. Its output is streamed and the localhost URL opens as a browser
                  tab. <code>serve_stop</code> stops it.
                </li>
              </ul>
              <p>The worker names its tools in JSON:</p>
              <pre>
                <code>{`write_files, write_file, read_file, list_dir, run, serve, serve_stop, checkpoint,
web_search, diagnostics, definition, references, symbols, hover, remember,
test, finish, mcp__<server>__<tool>`}</code>
              </pre>

              <h2 id="research">Research mode</h2>
              <p>
                Set the reply mode to research when the answer needs sources. Tools are{" "}
                <code>academic_search</code>, <code>web_search</code>,{" "}
                <code>search_workspace</code>, <code>read_file</code>, <code>list_dir</code> and{" "}
                <code>research_write</code>.
              </p>
              <ul>
                <li>Tools that change the project are blocked, and so is finish.</li>
                <li>
                  <code>research_write</code> is the only deliverable. It writes one markdown
                  report and appends a Sources section from the sources array.
                </li>
                <li>
                  DOIs are resolved through Crossref and OpenAlex, so author, year and journal
                  metadata come from the record rather than the model.
                </li>
                <li>
                  The default path is{" "}
                  <code>~/ptype/research/&lt;slug&gt;-YYYY-MM-DD-HHMM.md</code>. An output path may
                  be a markdown file or a folder under home.
                </li>
                <li>
                  <code>academicOnly</code> filters the Sources section to DOI, arXiv, PubMed, .edu,
                  .ac and known scholarly publishers. Everything else is dropped and counted.
                </li>
              </ul>

              <h2 id="lsp">Language servers</h2>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Language</th>
                    <th scope="col">Server</th>
                  </tr>
                </thead>
                <tbody>
                  {LSP.map(([lang, server]) => (
                    <tr key={lang}>
                      <th scope="row">{lang}</th>
                      <td>{server}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                Inventory at <code>GET /api/lsp</code>. Diagnostics through{" "}
                <code>POST /api/lsp</code> with <code>{`{"op":"diagnostics","path":"...","project_id":"..."}`}</code>
                . The ops are diagnostics, definition, references, symbols and hover.
              </p>

              <h2 id="memory">Memory</h2>
              <ul>
                <li>Scopes are global, project and agent.</li>
                <li>
                  Files live in{" "}
                  <code>~/ptype/memory/&#123;global,projects/&lt;id&gt;,agents/&lt;agent&gt;&#125;/*.md</code>.
                </li>
                <li>
                  Levels are <code>nobot</code> for read, <code>subbot</code> for read, write and
                  create, and <code>superbot</code> for delete as well. The default is subbot.
                </li>
                <li>
                  There is no per-session todo. Use ledger tasks or project requests instead.
                </li>
              </ul>

              <h2 id="safety">Safety</h2>
              <ul>
                <li>No authentication, and CORS allows any origin. Do not expose port 8787.</li>
                <li>
                  A remote model provider receives prompts, tool results and file excerpts. A
                  workspace may contain secrets, and the worker can read it.
                </li>
                <li>
                  In auto mode the agent writes files and runs shell commands without asking. The
                  ask-first posture is recorded per machine in <code>~/.config/ptype/tui.json</code>.
                </li>
                <li>
                  <code>web_search</code> and <code>academic_search</code> are the only designated
                  network tools. Queries leave the machine.
                </li>
              </ul>

              <h2 id="loop">Minimal loop</h2>
              <ol>
                <li>
                  <code>GET /api/health</code>
                </li>
                <li>
                  <code>GET /api/models</code>
                </li>
                <li>Find or create a project.</li>
                <li>
                  Create a request with a <code>result_path</code>.
                </li>
                <li>
                  Start a run with <code>POST /api/runs</code> or <code>run_task</code>.
                </li>
                <li>Read the thread and the diffs.</li>
                <li>Report evidence, not claims.</li>
              </ol>

              <p>
                The same reference as plain text lives at{" "}
                <a href="/foragents.txt">/foragents.txt</a>. The human manual is at{" "}
                <a href="/foragents#routes">the reference</a>.
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
