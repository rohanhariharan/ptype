import type { Metadata } from "next";
import type { ReactNode } from "react";
import Nav from "@/components/Nav";
import styles from "./docs.module.css";

export const metadata: Metadata = {
  title: "Docs · ptype",
  description:
    "The complete Motif/ptype manual: install on macOS, Windows and Linux; talk to Pip; projects and requests; agents and verification; Pips, plugins and presets; models and thinking; MCP client and server; language servers; memory; local search; background work; Tachyon; HTTP API; security; development and troubleshooting.",
};

const SECTIONS: [string, string][] = [
  ["start", "Start here"],
  ["install", "Install & first run"],
  ["data", "Where everything lives"],
  ["concepts", "Core concepts"],
  ["lifecycle", "Requests, runs & verification"],
  ["talk", "Talk, Pip & reply modes"],
  ["thinking", "Thinking, automode & context"],
  ["commands", "Commands & keyboard"],
  ["pips", "Pips, presets & plugins"],
  ["models", "Models & providers"],
  ["mcp", "MCP: both directions"],
  ["lsp", "Language servers"],
  ["memory", "Memory"],
  ["search", "Search & RAG"],
  ["web", "Web & academic search"],
  ["research", "Research mode"],
  ["background", "Background & run control"],
  ["mesh", "Tachyon, Interlink & the wire"],
  ["api", "HTTP API & automation"],
  ["settings", "Settings & appearance"],
  ["troubleshooting", "Troubleshooting"],
  ["security", "Security & privacy"],
  ["development", "Development & releases"],
];

function Code({ children }: { children: ReactNode }) {
  return <pre className={styles.code}>{children}</pre>;
}

function Inline({ children }: { children: ReactNode }) {
  return <span className={styles.k}>{children}</span>;
}

function Note({ children }: { children: ReactNode }) {
  return <div className={styles.note}>{children}</div>;
}

function Warn({ children }: { children: ReactNode }) {
  return <div className={`${styles.note} ${styles.warn}`}>{children}</div>;
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DocsPage() {
  return (
    <>
      <Nav minimal />
      <main id="top">
        <section className="section" style={{ paddingTop: 112 }}>
          <div className="wrap">
            <div className={styles.layout}>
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
                  <h3>Start here</h3>
                  <p>
                    ptype is a <strong>local-first AI console</strong>. You talk to Pip, Pip files
                    work into projects, and a real worker agent writes files into a workspace on your
                    disk. Nothing is hosted by us: there is no account, no subscription and no
                    telemetry in the app. The engine and the projects live on your machine.
                  </p>
                  <p>The shortest useful loop is:</p>
                  <ol className={styles.steps}>
                    <li>Install Motif and choose a model.</li>
                    <li>Tell Pip what you want to make.</li>
                    <li>Check the project, the requests and their <em>result paths</em>.</li>
                    <li>Run a request and watch the agent work in Talk or Requests.</li>
                    <li>Open the finished files from the result path, or inspect the run thread.</li>
                  </ol>
                  <Note>
                    If you are an external agent — Claude Code, opencode, Codex, a script — read{" "}
                    <a href="/foragents">/foragents</a>. It is the machine-oriented companion to this
                    page, with the MCP tool table, HTTP routes, workspace rules and copy-paste
                    examples.
                  </Note>
                </section>

                <section id="install" className={styles.section}>
                  <h3>Install &amp; first run</h3>
                  <h4>Downloads</h4>
                  <p>
                    Get the latest build from <a href="/downloads">ptype.app/downloads</a>. Current
                    releases ship native installers for:
                  </p>
                  <Table
                    head={["Platform", "Format", "Notes"]}
                    rows={[
                      ["macOS Apple silicon", ".dmg", "macOS 11 or newer; arm64"],
                      ["macOS Intel", ".dmg", "macOS 11 or newer; x86_64"],
                      ["Windows x64", ".exe + .msi", "Windows 10/11; NSIS or MSI installer"],
                      ["Linux x64", ".deb + .rpm", "Ubuntu 22.04/Debian 12 or a compatible distro"],
                      ["Linux arm64", ".deb + .rpm", "64-bit ARM Linux"],
                    ]}
                  />
                  <p>
                    The app includes a <strong>self-contained engine</strong>; installing Motif does
                    not require Node.js, Python, Rust or a separate server. You do need a model
                    endpoint (see <a href="#models">Models</a>). Ollama is the local default.
                  </p>

                  <h4>macOS</h4>
                  <p>
                    Open the <Inline>.dmg</Inline> and drag Motif to Applications, or use the
                    one-line installer:
                  </p>
                  <Code>{`curl -fsSL https://ptype.app/install | sh`}</Code>
                  <p>
                    The script reads the website manifest, picks the Apple silicon or Intel DMG,
                    installs it to <Inline>/Applications</Inline>, clears the quarantine flag and
                    opens the app. Builds are ad-hoc signed, not notarized; if macOS still blocks a
                    manual install, right-click → Open once.
                  </p>

                  <h4>Windows</h4>
                  <p>
                    Run <Inline>Motif_…_x64-setup.exe</Inline> (NSIS) or install the{" "}
                    <Inline>.msi</Inline>. SmartScreen may warn because the build is not
                    code-signed; use “More info → Run anyway” if you trust the download.
                  </p>

                  <h4>Linux</h4>
                  <Code>{`# Debian / Ubuntu — .deb
sudo apt install ./Motif_2.0.0_amd64.deb

# Fedora / RHEL — .rpm
sudo dnf install ./Motif-2.0.0-1.x86_64.rpm`}</Code>
                  <p>
                    The desktop app uses WebKitGTK 4.1. The package dependencies pull in the GTK and
                    WebKit runtime. On ARM, use the arm64 packages. AppImages are not currently
                    published because the uncompressed AppImage exceeds the static website
                    repository&apos;s 100 MB per-file limit; Linux is served as deb/rpm.
                  </p>

                  <h4>First launch</h4>
                  <ol className={styles.steps}>
                    <li>
                      Motif asks for a display name and your agreement to the terms/privacy policy.
                      The name is stored locally and is only used in the UI.
                    </li>
                    <li>
                      The model setup opens. Pick a free OpenRouter preset, use local Ollama, or
                      enter an OpenAI-compatible or Anthropic endpoint. Test the endpoint and save.
                    </li>
                    <li>
                      You land on the start screen. Type a prompt, or open a Talk tab. The prompt is
                      sent to Pip; Pip decides whether this is conversation or work.
                    </li>
                    <li>
                      If it is work, Pip creates a project and requests. Requests are only runnable
                      once they have a <strong>result path</strong>.
                    </li>
                    <li>
                      Run a request from Talk (Automode on), Requests, Overview, or the agent API.
                      The run writes into the project workspace, verifies it, commits it, and copies
                      the result to the promised path.
                    </li>
                  </ol>
                  <p>
                    On subsequent launches the engine starts with the app. Provider settings survive
                    restarts; the engine listens on <Inline>http://localhost:8787</Inline> by default.
                  </p>
                </section>

                <section id="data" className={styles.section}>
                  <h3>Where everything lives</h3>
                  <p>
                    The installed app runs its engine with the working directory{" "}
                    <Inline>~/ptype</Inline>. That makes the layout easy to reason about:
                  </p>
                  <Code>{`~/ptype/
  ptype.db                  SQLite ledger: projects, requests, threads, events,
                            memories, RAG chunks, settings, jobs, plugins…
  <project-slug>/           the agent's real workspace for one project
    .git/                   commits made after a passing run
    <source files>
  memory/
    global/                 global memory .md files
    projects/<id>/          project-scoped memory
    agents/<agent>/         agent-scoped memory
  models/                   optional local model assets
  …`}</Code>
                  <p>
                    The workspace directory is derived from the project <em>title</em>: lower-cased,
                    with runs of non-alphanumeric characters collapsed to <Inline>-</Inline>, capped
                    at 40 characters. A project called “Ledger a local first Python 3” becomes{" "}
                    <Inline>~/ptype/ledger-a-local-first-python-3</Inline>.
                  </p>
                  <p>
                    The <strong>result path</strong> is different from the workspace. It is the
                    destination the person promised the work will land in — a folder or a file. After
                    a passing run ptype copies the workspace into that destination (excluding
                    caches such as <Inline>__pycache__</Inline>,{" "}
                    <Inline>.pytest_cache</Inline>, <Inline>node_modules</Inline> and{" "}
                    <Inline>.venv</Inline>). A failed run does not copy and does not commit.
                  </p>
                  <p>Other local state:</p>
                  <Table
                    head={["Thing", "Where"]}
                    rows={[
                      ["Provider + model + API key", "engine settings in ptype.db"],
                      ["Display name, theme, thinking level, reply mode, automode", "browser localStorage in the desktop WebView"],
                      ["MCP client servers", "~/.config/ptype/mcp.json (override: PTYPE_MCP_CONFIG)"],
                      ["Downloads / installers", "ptype.app/downloads (served from the website repo)"],
                      ["Memory files", "~/ptype/memory/**/*.md"],
                      ["RAG index", "rag_chunks / rag_meta tables in ptype.db"],
                    ]}
                  />
                  <p>
                    To back up, quit Motif and copy <Inline>~/ptype</Inline>. To reset projects
                    without deleting the whole directory, use Settings → General → Clear all projects.
                    Clearing is irreversible.
                  </p>
                </section>

                <section id="concepts" className={styles.section}>
                  <h3>Core concepts</h3>
                  <Table
                    head={["Term", "Meaning"]}
                    rows={[
                      ["Project", "A body of work with a title, a brief, a code and a git hash. It owns requests and a workspace."],
                      ["Request / task", "One concrete unit of work inside a project. Every request has a result path. The UI calls them requests; the ledger calls them tasks."],
                      ["Result path", "A file or folder where the finished work lands. Required. It can be outside the workspace."],
                      ["Workspace", "~/ptype/<project-slug>. The agent's working directory and git repository."],
                      ["Run", "One execution of the agent on a request. It has steps, attempts, actions, a tester and a final status."],
                      ["Thread", "The conversation and actions for one request, shown in Talk's chat switcher and RunDetail."],
                      ["Attempt", "One full pass of the agent loop. Up to three attempts; a failed attempt is fed back to the next."],
                      ["Pip", "A standing worker profile: name, colour, model, job preset and optional project. Up to five."],
                      ["Builder / tester", "Roles inferred from a Pip's job. The builder does the work; the tester reviews the result."],
                      ["Preset", "A reusable role prompt. The prompt root wraps it and supplies the workspace and project id."],
                      ["Plugin", "An installable role that contributes a preset and extra working guidance to runs."],
                      ["Background job", "A detached Pip chat. It has its own status, messages and stop/delete controls."],
                      ["Memory", "A markdown note with global, project or agent scope. Separate from the RAG index."],
                      ["RAG", "Local full-text + optional Ollama embeddings over project workspaces, with citations."],
                      ["MCP", "Model Context Protocol. ptype is both a server for external agents and a client for external tool servers."],
                      ["LSP", "Language Server Protocol. ptype spawns real language servers for diagnostics and code intelligence."],
                      ["Tachyon", "The agent mesh and ledger view: providers, working groups, handoffs, messages and the Table."],
                      ["Interlink", "The task semantics underneath Tachyon: dependencies, atomic claims and append-only events."],
                    ]}
                  />
                  <p>
                    A project is not a folder you have to create first. Pip can create it from a
                    description, and the workspace appears the first time the agent runs. Requests
                    are the unit of intent; files are the unit of evidence.
                  </p>
                </section>

                <section id="lifecycle" className={styles.section}>
                  <h3>Requests, runs &amp; verification</h3>
                  <h4>The request lifecycle</h4>
                  <ol className={styles.steps}>
                    <li>
                      <strong>File it.</strong> A request has a title and a result path. In the UI,
                      Requests requires the path before Add, and offers “Ask Pip” to suggest one.
                      Pip's <Inline>create_request</Inline> tool refuses to file one without it.
                    </li>
                    <li>
                      <strong>Decide readiness.</strong> Requests with no dependencies are ready.
                      A request with <Inline>depends_on</Inline> is blocked until every dependency is
                      done. The visible UI state can be <Inline>timely</Inline> or{" "}
                      <Inline>overdue</Inline>; the computed Interlink state is{" "}
                      <Inline>blocked → ready → running → done</Inline> (or{" "}
                      <Inline>flagged</Inline>).
                    </li>
                    <li>
                      <strong>Run the agent.</strong> One request is picked. The project workspace is
                      created if needed. The team is deputed from the Pips.
                    </li>
                    <li>
                      <strong>Preflight.</strong> The existing workspace is checked before the
                      worker starts: Python compiles and, if <Inline>tests/</Inline> exists, pytest
                      runs; plain JS gets <Inline>node --check</Inline>. The result is included in
                      the worker's brief.
                    </li>
                    <li>
                      <strong>Work.</strong> The model reads the workspace, writes real files, runs
                      safe commands and language servers, and verifies. It gets 12 steps per
                      attempt, 20 history entries and three attempts.
                    </li>
                    <li>
                      <strong>Objective gate.</strong> Writing files is not enough. After writes,
                      ptype runs the language-aware check. A failed compile/test rejects the
                      attempt and feeds the exact output back. A request with no files is rejected.
                    </li>
                    <li>
                      <strong>LSP gate.</strong> If a language server is available for the written
                      files, its errors also reject the attempt.
                    </li>
                    <li>
                      <strong>Tester Pip.</strong> If a tester Pip exists, it reviews the produced
                      files and the objective verdict. A flag rejects the attempt.
                    </li>
                    <li>
                      <strong>Commit.</strong> Only a passing task is committed to the workspace git
                      repository. A failed run does not create a commit.
                    </li>
                    <li>
                      <strong>Deliver.</strong> A passing task is copied to its result path. The
                      task becomes <Inline>done</Inline>; the run becomes <Inline>done</Inline>.
                    </li>
                  </ol>

                  <h4>Run states</h4>
                  <Table
                    head={["State", "Meaning"]}
                    rows={[
                      ["queued", "Accepted but not started."],
                      ["running", "The worker is iterating. The UI shows actions, thoughts and diffs live."],
                      ["done", "The request's state is done and the objective/tester gate passed."],
                      ["error", "The run finished without the task passing. The thread keeps the failure detail."],
                      ["stopped", "The person stopped the run, or the engine was asked to stop all work."],
                    ]}
                  />
                  <p>
                    Run control and the request list read the same ledger. A run is only marked{" "}
                    <Inline>done</Inline> when the request has actually reached the done state; a
                    failed run is <Inline>error</Inline>, not a false success.
                  </p>

                  <h4>What the worker can do</h4>
                  <p>
                    The worker is deliberately tool-driven. It must reply with one JSON object per
                    step:
                  </p>
                  <Table
                    head={["Tool", "Arguments", "What it does"]}
                    rows={[
                      ["write_files", "files: [{ path, content }]", "Write several files in one step (preferred)."],
                      ["write_file", "path, content", "Write one file."],
                      ["read_file", "path", "Read a file; PDFs are extracted to text."],
                      ["list_dir", "path", "List a directory."],
                      ["run", "cmd", "Run one allowlisted program with arguments. Not a shell."],
                      ["web_search", "query, limit?", "Search the public web for current information; returns titles, URLs and snippets."],
                      ["diagnostics", "path", "Real compiler errors from the language server."],
                      ["definition / references / hover", "path, line, col", "Language-server navigation."],
                      ["symbols", "path", "Document symbols."],
                      ["remember", "text, kind, file", "Create a durable markdown memory."],
                      ["test", "cmd, summary", "Run a verification command and finish on success."],
                      ["finish", "summary, test?", "Finish; an optional test command becomes the gate."],
                    ]}
                  />
                  <p>
                    Paths are relative to <Inline>~/ptype/{"<project-slug>"}</Inline>. Line and column
                    are 1-based. The worker is told not to list the same directory repeatedly; after
                    a few no-write probes, exploration is closed and it must write.
                  </p>

                  <h4>The command rule</h4>
                  <p>
                    <Inline>run</Inline> executes <strong>one program</strong> and its arguments. It
                    is not a shell: no <Inline>&amp;&amp;</Inline>, pipes, <Inline>;</Inline>{" "}
                    redirection, <Inline>$(...)</Inline>, globs or compound expressions. Allowed
                    programs are <Inline>node</Inline>, <Inline>python3</Inline>,{" "}
                    <Inline>python</Inline>, <Inline>pwd</Inline>, <Inline>ls</Inline>,{" "}
                    <Inline>cat</Inline>, <Inline>head</Inline>, <Inline>tail</Inline>,{" "}
                    <Inline>wc</Inline>, <Inline>grep</Inline>, <Inline>echo</Inline>,{" "}
                    <Inline>mkdir</Inline>, <Inline>touch</Inline>, <Inline>git</Inline>,{" "}
                    <Inline>sort</Inline>, <Inline>uniq</Inline>, <Inline>find</Inline>,{" "}
                    <Inline>printf</Inline>, <Inline>sed</Inline>, <Inline>awk</Inline> and{" "}
                    <Inline>true</Inline>. Commands time out after 20 seconds; paths cannot escape the
                    workspace; the worker prompt says there is no network, but this is an allowlist,
                    not an OS-level network sandbox, and the child process gets the workspace as HOME. A <Inline>test</Inline> command may be a short{" "}
                    <Inline>&amp;&amp;</Inline> sequence (for example compile then pytest), because
                    verification commands commonly need it.
                  </p>

                  <h4>Verification rules</h4>
                  <ul>
                    <li>
                      Python project: <Inline>python3 -m compileall -q .</Inline> always;{" "}
                      <Inline>python3 -m pytest -q</Inline> when a <Inline>tests/</Inline> directory
                      exists. A missing pytest does not count as a code failure.
                    </li>
                    <li>
                      Plain JS files at the workspace root: <Inline>node --check file.js</Inline>.
                    </li>
                    <li>
                      LSP diagnostics on every file written, when a server is installed.
                    </li>
                    <li>
                      The tester Pip, if configured, reviews the last five written files.
                    </li>
                    <li>
                      No files produced, or a failed gate, means the request stays open and the
                      attempt is repeated with the failure text.
                    </li>
                  </ul>
                  <Warn>
                    A failed run can leave partial files in the workspace. That is intentional — the
                    next attempt works from the current state. Failed work is not committed and is
                    not copied to the result path. Use the thread's diffs to see exactly what
                    changed.
                  </Warn>
                </section>

                <section id="talk" className={styles.section}>
                  <h3>Talk, Pip &amp; reply modes</h3>
                  <p>
                    Talk is a conversation first. A greeting, an opinion, a general question or a
                    brainstorm stays conversation: Pip does not create a project or call a work tool
                    just because it can. When the message is about the person's projects, files or
                    work, Pip may act. When you explicitly ask for a change, it may write.
                  </p>
                  <h4>Reply modes</h4>
                  <Table
                    head={["Mode", "Behavior"]}
                    rows={[
                      ["Talk", "Conversational and concise. Markdown when it clarifies. Work tools are blocked for ordinary conversation."],
                      ["Code", "Lead with working code; use tools, cite exact paths, run checks, keep prose short."],
                      ["Plan", "Plan instead of execute. May create a project, file requests and use plan; cannot run_task, write_file, run, memory_write or memory_delete."],
                      ["Explain", "Read and explain only. Only show_project, show_projects, digest, search_workspace, list_dir, read_file, memory_read and the LSP read tools are allowed."],
                      ["Research", "Deep research for academic sources, an evidence-backed answer, or a source collection. Search and read tools only. The turn ends by writing one .md report with every source; prose answers and finish are blocked."],
                    ]}
                  />
                  <h4>What Pip can see</h4>
                  <p>
                    Every Talk turn gets a compact state of every project: titles, ids, briefs,
                    progress, overdue counts and open request titles with their result paths. It also
                    gets the current model/provider, the selected mode, the thinking level and the
                    conversation history. It does not silently read every file; it must use a tool.
                  </p>
                  <h4>Tool loop</h4>
                  <p>
                    Pip may take up to 12 steps in a Talk turn. Each step is either prose or one
                    JSON action, never both. After a tool result, Pip continues until it can answer.
                    Research turns get up to 24 steps with a 10-step search budget: after that,
                    searching is closed and the model must call <Inline>research_write</Inline>.
                    It can call <Inline>ask_user</Inline> to open the question island instead of
                    asking a work question in prose. Questions support 1–10 items, multiple choice,
                    and a free-text “Something else” answer when a choice is not enough.
                  </p>
                  <h4>Chat switcher and threads</h4>
                  <p>
                    The header's Pip menu contains the live Pip chat and every run thread, newest
                    first. Selecting a run opens its <Inline>RunDetail</Inline>: the produced files,
                    actions and conversation. “Clear conversation” resets the live chat without
                    deleting project history.
                  </p>
                  <h4>Context sidebar</h4>
                  <p>
                    The tiny panel icon at the top-right of Talk opens a full-height workspace
                    sidebar. It shows:
                  </p>
                  <ul>
                    <li>
                      <strong>Language servers</strong> — every configured server, its extensions and
                      whether it is installed, plus the workspace root.
                    </li>
                    <li>
                      <strong>Active MCPs</strong> — enabled external MCP servers, transport, tool
                      count and live/off state.
                    </li>
                    <li>
                      <strong>Todo</strong> — all open project requests across projects. Selecting one
                      opens its project.
                    </li>
                  </ul>
                  <p>
                    The panel has its own refresh and close controls. Escape closes it. There is no
                    separate per-session todo list; the Todo section is project work. Use the ledger
                    task tools if you need a session-like queue for agents.
                  </p>
                  <h4>Copy, stop, retry</h4>
                  <p>
                    Copy a finished Pip reply with the copy button. Stop a turn with the square
                    button or <Inline>/stop</Inline>; Stop aborts the model call, any action, and a
                    run started by this turn. If a run fails, open its thread, read the gate failure,
                    then run the request again — the next attempt starts from the current workspace.
                  </p>
                </section>

                <section id="thinking" className={styles.section}>
                  <h3>Thinking, automode &amp; context</h3>
                  <h4>Thinking levels</h4>
                  <p>
                    The slider has five positions. Its labels and effect depend on the provider:
                  </p>
                  <Table
                    head={["Level", "Ollama", "Anthropic", "OpenAI-compatible"]}
                    rows={[
                      ["0", "Low; native thinking is explicitly off, prompt guidance is brief", "1k budget", "Minimal reasoning effort"],
                      ["1", "Medium; native thinking on only if /api/show reports the capability", "2k budget", "Low effort"],
                      ["2", "High; native thinking when available", "4k budget", "Medium effort"],
                      ["3", "Deep; native thinking when available", "8k budget", "High effort"],
                      ["4", "Max; native thinking when available", "16k budget", "High effort"],
                    ]}
                  />
                  <p>
                    For Ollama, the engine checks <Inline>/api/show</Inline> once per model for a{" "}
                    <Inline>thinking</Inline> capability. A non-thinking model never receives{" "}
                    <Inline>think:true</Inline>. The local system prompt still carries a short
                    thinking instruction at every level. For Anthropic the budget is{" "}
                    <Inline>budget_tokens</Inline>; for OpenAI-compatible endpoints it is{" "}
                    <Inline>reasoning_effort</Inline>. Native reasoning tokens appear in the
                    “thoughts” disclosure when the provider returns them. Tool-JSON worker calls
                    force native thinking off so the model spends its budget on a valid tool object
                    rather than hidden prose.
                  </p>
                  <h4>Automode</h4>
                  <p>
                    Automode is the permission for Pip to start a run from Talk. With Automode off,
                    asking Pip to run work creates/selects the request and asks for confirmation; it
                    does not silently start an agent. With Automode on, the run starts and its diffs,
                    actions and result stream into the thread. Background jobs run with Automode on
                    by default. Automode does not bypass verification or the pause switch.
                  </p>
                  <h4>Context dial</h4>
                  <p>
                    The ring estimates how much of the active model's context window this chat and
                    the live project state occupy. It is an estimate (roughly characters ÷ 4), not a
                    tokenizer. Click it for used/limit/left, a model shortcut and “Clear chat”.
                  </p>
                  <p>
                    Ollama models report their own context length; Anthropic defaults to 200k and
                    OpenAI-compatible endpoints to 128k unless the provider reports one. The local
                    fallback is 32k. The engine's context is a conversation budget, not a hard
                    filesystem limit.
                  </p>
                </section>

                <section id="commands" className={styles.section}>
                  <h3>Commands &amp; keyboard</h3>
                  <h4>Talk slash commands</h4>
                  <Table
                    head={["Command", "What it does"]}
                    rows={[
                      ["/run", "Run the next task, or the title after the command."],
                      ["/bg", "Start a background chat with the rest of the line."],
                      ["/inbox", "Open Requests."],
                      ["/review", "Open Requests to review a run."],
                      ["/control", "Open the run control drawer."],
                      ["/pause · /resume", "Pause or resume all new work."],
                      ["/stop", "Stop every running run, background job and mesh agent."],
                      ["/status", "Count pending requests, runs, jobs and agents; show paused/live."],
                      ["/digest", "Ask for a local standup: changed, blocked, needs review."],
                      ["/rag", "Search project files with citations."],
                      ["/memory", "Search what Pip remembers."],
                      ["/remember", "Save a global memory."],
                      ["/open", "Reveal a file or folder in Finder/Explorer."],
                      ["/agents", "Open Pips."],
                      ["/model", "Show the active provider, model and context."],
                      ["/plan", "Plan the rest of the line into steps/requests."],
                      ["/research", "Switch Talk to Research mode and show its settings."],
                      ["/new", "Create a project from the rest of the line."],
                      ["/show", "Show your projects."],
                      ["/help", "Explain what Pip can do."],
                      ["/clear", "Clear the live conversation."],
                    ]}
                  />
                  <p>
                    Typing <Inline>/</Inline> opens the command palette; typing{" "}
                    <Inline>@</Inline> opens the Pip mention palette. A mention such as{" "}
                    <Inline>@Tester</Inline> hands the turn to that Pip's model and job.
                  </p>
                  <h4>Keyboard</h4>
                  <Table
                    head={["Shortcut", "Action"]}
                    rows={[
                      ["⌘K / Ctrl+K", "Open or close the command palette."],
                      ["Ctrl+C", "Open the command palette when not typing and nothing is selected; otherwise normal copy."],
                      ["⌘N / Ctrl+N", "Open the new-tab chooser."],
                      ["⇧⌘N / Shift+Ctrl+N", "Open quick request capture."],
                      ["⌘W / Ctrl+W", "Close the active tab."],
                      ["1 … 9", "Switch to the numbered open tab when not typing."],
                      ["Escape", "Close the nearest menu, sidebar or modal."],
                      ["Enter / Shift+Enter", "Send / newline in Talk."],
                      ["← / →", "Move between Pips in the Pips carousel."],
                    ]}
                  />
                  <p>
                    The command palette includes navigation, new request, settings, model setup,
                    control center, pause/stop, tab actions, layouts, themes, reply modes, thinking
                    levels and Automode. Use it when you do not remember where a surface lives.
                  </p>
                </section>

                <section id="pips" className={styles.section}>
                  <h3>Pips, presets &amp; plugins</h3>
                  <h4>Pips</h4>
                  <p>
                    A Pip is a standing worker: a name, five-colour palette, default model, optional
                    project and a job preset. Up to five can exist. When a run starts, the Pips are
                    classified into builder, tester, scout and planner roles; the first Pip for each
                    role is deputed. An unstated role defaults to builder. The run's actions and
                    Tachyon working groups show who was deputed.
                  </p>
                  <ul>
                    <li><strong>Hatch</strong> creates a Pip; <strong>Retire</strong> removes one.</li>
                    <li><strong>Model</strong> can be “default · active provider” or a specific model.</li>
                    <li><strong>Project</strong> can be “any project” or one project.</li>
                    <li><strong>Job</strong> is the role preset; “custom” lets you type a job string.</li>
                  </ul>
                  <h4>Presets</h4>
                  <p>
                    The prompt root wraps every role. Default placeholders:
                  </p>
                  <Code>{`{role}            the selected preset prompt
{file}            the real workspace path
{project hash}    the project id / git hash`}</Code>
                  <p>
                    Built-in presets: Builder, Tester, Scout, Planner. You can add, rename, edit and
                    delete presets under Pips → Manage Pips → Job Presets. Changes are debounced and
                    persisted. Plugin presets are added to the same job picker.
                  </p>
                  <h4>Plugins</h4>
                  <p>
                    Plugins are local roles, not remote extensions. Installing one adds its preset to
                    the job picker and its guidance to worker prompts. Enabled plugins contribute
                    across categories: build, quality, docs, git, data, integration and product.
                    Current catalog:
                  </p>
                  <Table
                    head={["Plugin", "Category", "Role"]}
                    rows={[
                      ["Engineer", "build", "Complete, working implementation with edge cases."],
                      ["Test Author", "quality", "Write the failing test first, then make it pass."],
                      ["Refactorer", "quality", "Small, safe, green steps."],
                      ["Performance Hunter", "quality", "Measure, fix one bottleneck, measure again."],
                      ["Docs Writer", "docs", "README, usage notes, earned comments."],
                      ["Changelog Keeper", "docs", "Keep a CHANGELOG.md, newest first."],
                      ["Git Steward", "git", "Conventional, scoped, one-concern commits."],
                      ["Data Wrangler", "data", "Read/transform/write CSV or JSON and verify."],
                      ["SQL Architect", "data", "Schema, keys, migrations and queries."],
                      ["API Scout", "integration", "Map entry points before changing integration code."],
                      ["Webcraft", "build", "Semantic HTML and real CSS."],
                      ["Localiser", "product", "Extract strings and keep locales in sync."],
                    ]}
                  />
                  <p>
                    Manage them in Plugins: install from the catalog, toggle enabled, remove. There is
                    no account, plan or license gate.
                  </p>
                </section>

                <section id="models" className={styles.section}>
                  <h3>Models &amp; providers</h3>
                  <p>
                    Motif speaks three provider families. Pick one in first-run setup, the model chip
                    in Talk, or Settings → Model.
                  </p>
                  <Table
                    head={["Provider", "Endpoint", "Notes"]}
                    rows={[
                      ["Ollama", "http://localhost:11434", "Local default. Uses /api/chat, /api/tags, /api/show, /api/embed."],
                      ["OpenAI-compatible", "Any base URL", "OpenAI, OpenRouter, Groq, LM Studio, vLLM, a gateway. Usually needs a key."],
                      ["Anthropic", "https://api.anthropic.com", "Claude directly. Native extended thinking budget."],
                    ]}
                  />
                  <p>
                    <strong>Free models:</strong> the setup dialog includes OpenRouter free presets:
                    Auto · free router, Nemotron 3 Ultra, Laguna S 2.1 and Qwen3.8 27B. They need one
                    free OpenRouter key and no card. Model IDs rotate; Auto is the stable choice. A
                    remote provider means prompts and file excerpts you send it leave your machine —
                    local Ollama is the privacy-preserving path.
                  </p>
                  <p>
                    The provider settings are stored in the local ledger and survive restarts. The
                    active endpoint is returned by <Inline>GET /api/config</Inline> and{" "}
                    <Inline>GET /api/models</Inline>. <Inline>POST /api/config</Inline> switches it;
                    the test action does a real one-shot completion rather than only checking a port.
                  </p>
                  <p>
                    A Pip can override the model per worker. A background job and a run use the
                    selected builder Pip's model if set; otherwise the active provider's model. The
                    context dial reads the active model's reported context length.
                  </p>
                  <Note>
                    Ollama is optional. The engine also starts without a model, but Pip cannot answer
                    until an endpoint is configured. If Ollama is running and a model is pulled, the
                    default flow “just works”.
                  </Note>
                </section>

                <section id="mcp" className={styles.section}>
                  <h3>MCP: both directions</h3>
                  <p>MCP has two distinct meanings in ptype.</p>
                  <h4>1. ptype as an MCP server</h4>
                  <p>
                    Motif exposes a JSON-RPC 2.0 MCP server so other agents can drive the ledger:
                  </p>
                  <Code>{`POST http://localhost:8787/mcp
Content-Type: application/json
Mcp-Session-Id: <returned by initialize>

# also accepted: /api/mcp`}</Code>
                  <p>
                    Protocol version <Inline>2024-11-05</Inline>. Methods:{" "}
                    <Inline>initialize</Inline>, <Inline>notifications/initialized</Inline>,{" "}
                    <Inline>notifications/cancelled</Inline>, <Inline>ping</Inline>,{" "}
                    <Inline>tools/list</Inline> and <Inline>tools/call</Inline>. The server returns a{" "}
                    <Inline>Mcp-Session-Id</Inline> header from <Inline>initialize</Inline>; send it
                    on later calls so the agent identity is attributed correctly. Client identity
                    comes from <Inline>clientInfo.name</Inline>.
                  </p>
                  <p>The MCP tools fall into four groups:</p>
                  <Table
                    head={["Group", "Tools"]}
                    rows={[
                      ["Projects & requests", "list_projects, create_project, list_requests, create_request, run_task"],
                      ["Ledger & Interlink", "task_create, task_claim, task_await, task_finish, task_flag, ledger_query, ledger_events, signal, roster"],
                      ["Collaboration", "send_message, inbox, await_message"],
                      ["Memory & intelligence", "ask, timeline, diagnostics, get_provider, memory_create, memory_write, memory_read, memory_delete"],
                    ]}
                  />
                  <p>
                    The complete argument table, examples and copy-paste configs are on{" "}
                    <a href="/foragents">/foragents</a>. The important semantics:
                  </p>
                  <ul>
                    <li>Claims are atomic. Two agents cannot claim the same ready task.</li>
                    <li>Dependencies release automatically when all dependencies finish.</li>
                    <li>Flagged work is not silently buried; it can be picked up/handed off.</li>
                    <li>Messages can be directed or broadcast and can attach to a task.</li>
                    <li>Memory access is enforced per agent: nobot read, subbot read/write/create, superbot all.</li>
                    <li><Inline>run_task</Inline> is long-running and destructive: it writes files and commits.</li>
                  </ul>
                  <h4>2. ptype as an MCP client</h4>
                  <p>
                    Pip can consume external MCP servers. Add stdio or HTTP servers in MCPs; they are
                    stored in <Inline>~/.config/ptype/mcp.json</Inline> (override{" "}
                    <Inline>PTYPE_MCP_CONFIG</Inline>). A server entry looks like:
                  </p>
                  <Code>{`{
  "servers": [
    {
      "name": "filesystem",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]
    },
    {
      "name": "github",
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": { "Authorization": "Bearer \${GITHUB_TOKEN}" }
    }
  ]
}`}</Code>
                  <p>
                    Enabled servers are connected on demand. Their tools are namespaced{" "}
                    <Inline>mcp__server__tool</Inline> and only appear to Pip when connected. The
                    MCPs pane shows transport, connection state, tool count and errors, and can
                    enable, disable, reload or remove a server. The Talk sidebar shows active
                    servers too. A disconnected server is not callable by Pip.
                  </p>
                  <p>
                    The same MCPs pane controls <strong>memory access levels</strong> for agents that
                    connect to ptype as a server. Levels apply to the agent identity, not to a
                    particular tool call.
                  </p>
                  <Warn>
                    The MCP server and the HTTP API are local trusted services. There is currently no
                    authentication token on <Inline>/mcp</Inline> or <Inline>/api/*</Inline>, and CORS
                    allows any origin. Do not port-forward or expose port 8787 to an untrusted
                    network. See <a href="#security">Security &amp; privacy</a>.
                  </Warn>
                </section>

                <section id="lsp" className={styles.section}>
                  <h3>Language servers</h3>
                  <p>
                    ptype spawns real language servers over stdio (JSON-RPC with Content-Length
                    framing). Nothing is bundled: servers are discovered on PATH and in common
                    install locations. If none is installed, the tool says so and the agent carries
                    on.
                  </p>
                  <Table
                    head={["Language", "Servers tried", "Extensions"]}
                    rows={[
                      ["TypeScript / JavaScript", "typescript-language-server --stdio, then tsc --lsp --stdio (TypeScript 7 native)", ".ts .mts .cts .tsx .js .mjs .cjs .jsx"],
                      ["Python", "pyright-langserver --stdio, then pylsp", ".py"],
                      ["Go", "gopls", ".go"],
                      ["Rust", "rust-analyzer", ".rs"],
                      ["C / C++", "clangd", ".c .h .cc .cpp .cxx .hpp"],
                    ]}
                  />
                  <p>
                    Search order includes PATH, <Inline>/opt/homebrew/bin</Inline>,{" "}
                    <Inline>/usr/local/bin</Inline>, cargo, Volta, bun, Deno, pnpm and{" "}
                    <Inline>~/go/bin</Inline>. Override or add languages with{" "}
                    <Inline>PTYPE_LSP</Inline> (JSON map of extension → command and args). For a
                    TypeScript server that needs tsserver, point <Inline>PTYPE_TSSERVER</Inline> at
                    it.
                  </p>
                  <h4>What uses LSP</h4>
                  <ul>
                    <li>
                      <strong>Pip in Talk</strong>: diagnostics, definition, references, symbols,
                      hover. Pass a project id and a relative file path.
                    </li>
                    <li>
                      <strong>The worker agent</strong>: same tools inside a run, plus a diagnostics
                      gate on written files.
                    </li>
                    <li>
                      <strong>External MCP agents</strong>: the <Inline>diagnostics</Inline> tool is
                      exposed through the ptype MCP server. Definition/references are not exposed
                      over MCP; use ptype's Talk tools or your own language server.
                    </li>
                    <li>
                      <strong>Talk sidebar</strong>: every server, extensions and installed/missing
                      state; it refreshes on open or with ↻.
                    </li>
                  </ul>
                  <p>
                    A run's LSP gate only blocks on errors, not warnings. If a language server is
                    unavailable for a file, that file is skipped; the absence of a server does not
                    fail the run. Install the server if you want compiler-grade checks.
                  </p>
                  <Code>{`# examples
npm install -g typescript typescript-language-server
pip install pyright          # or: pip install python-lsp-server
go install golang.org/x/tools/gopls@latest
rustup component add rust-analyzer
brew install llvm            # provides clangd`}</Code>
                </section>

                <section id="memory" className={styles.section}>
                  <h3>Memory</h3>
                  <p>
                    Memory is not the chat log and not the RAG index. It is a set of local markdown
                    notes that agents intentionally save and later recall.
                  </p>
                  <Table
                    head={["Scope", "Where it lives", "Use"]}
                    rows={[
                      ["global", "~/ptype/memory/global", "facts and preferences that apply everywhere"],
                      ["project", "~/ptype/memory/projects/<project-id>", "decisions and constraints for one project"],
                      ["agent", "~/ptype/memory/agents/<agent>", "facts owned by one Pip or external agent"],
                    ]}
                  />
                  <p>
                    A memory has an id, scope, optional project/agent, kind (fact, preference,
                    decision or note), markdown text, a readable file name, an optional source
                    conversation and a pinned flag. File names are suffixed with the id so notes never
                    collide. The text is written exactly as markdown.
                  </p>
                  <h4>Access levels</h4>
                  <Table
                    head={["Level", "Can do"]}
                    rows={[
                      ["nobot", "read"],
                      ["subbot", "read, write, create"],
                      ["superbot", "read, write, create, delete"],
                    ]}
                  />
                  <p>
                    The default is subbot. Set a level per agent under MCPs → Memory access. The
                    levels are checked by the MCP memory tools; they are not a filesystem permission
                    on the markdown files.
                  </p>
                  <h4>Ways to use it</h4>
                  <ul>
                    <li>
                      Talk: <Inline>/remember what you learned</Inline> writes a global memory;{" "}
                      <Inline>/memory query</Inline> searches.
                    </li>
                    <li>
                      Pip's <Inline>memory_create</Inline>, <Inline>memory_read</Inline> and{" "}
                      <Inline>memory_write</Inline> actions.
                    </li>
                    <li>
                      Worker runs can call <Inline>remember</Inline>; the saved note is anchored to
                      that conversation/request.
                    </li>
                    <li>
                      External agents use the MCP memory tools and the configured level.
                    </li>
                  </ul>
                  <p>
                    Memory recall is lexical/embedding-backed inside ptype's own store. It is not a
                    hidden transcript. You can open the markdown files, edit them, back them up and
                    delete them. Deleting the SQLite ledger removes the indexed record; the .md
                    files are the readable copy.
                  </p>
                </section>

                <section id="search" className={styles.section}>
                  <h3>Search &amp; RAG</h3>
                  <p>
                    Search indexes the project workspaces into chunks and stores them in the same
                    SQLite ledger. It is local; files are read from{" "}
                    <Inline>~/ptype/&lt;project-slug&gt;</Inline>.
                  </p>
                  <ul>
                    <li>
                      Text extensions include Markdown, text, TS/JS, JSON, CSS, HTML, Python, Go,
                      Rust, YAML, TOML, shell, SQL and CSV.
                    </li>
                    <li>
                      It skips <Inline>node_modules</Inline>, <Inline>.git</Inline>, dist/build,
                      target, .next, .engine-build, binaries, coverage, .cache and out.
                    </li>
                    <li>
                      Chunks are line-addressed, hashed and cited as project, relative path and line
                      range.
                    </li>
                    <li>
                      With an Ollama provider, <Inline>nomic-embed-text</Inline> supplies local
                      embeddings. If the provider is not Ollama or the embed model is unavailable,
                      search stays keyword-only rather than failing.
                    </li>
                  </ul>
                  <p>
                    The Search tab auto-indexes an empty index on first open. Use Reindex after large
                    changes. The index progress is live and the result cards show the exact passage.
                    In Talk, <Inline>/rag topic</Inline> retrieves passages and cites them under the
                    answer. The RAG graph and status are exposed by{" "}
                    <Inline>GET /api/rag/status</Inline> and <Inline>GET /api/rag/graph</Inline>.
                  </p>
                  <Code>{`GET  /api/rag/status
GET  /api/rag/graph
POST /api/rag/index
POST /api/rag/query      { "text": "…", "k": 6, "project": "optional" }
POST /api/rag/ask        { "question": "…" }  → SSE tokens + sources

# Talk
/rag where is the SQLite schema created?
`}</Code>
                  <p>
                    RAG and memory are deliberately separate: RAG retrieves the code and docs you
                    already have; memory stores the decisions you want future agents to know.
                  </p>
                </section>

                <section id="web" className={styles.section}>
                  <h3>Web &amp; academic search</h3>
                  <p>
                    Pip, the worker agent and external MCP agents can search the public web without
                    an API key. The engine tries DuckDuckGo&apos;s HTML endpoint first and Bing&apos;s
                    RSS endpoint as a fallback. It returns a small set of results: title, URL and
                    snippet. It does not fetch or execute the pages.
                  </p>
                  <p>
                    <Inline>academic_search</Inline> is the scholarly companion. It queries OpenAlex
                    first and Crossref as a fallback, returning titles, authors, year, DOI/URL and
                    abstracts. It is metadata only — not full text.
                  </p>
                  <Code>{`Pip / worker tool:
{"tool":"web_search","query":"current Python 3.14 release notes","limit":5}

MCP tool:
web_search({ "query": "current Python 3.14 release notes", "limit": 5 })
academic_search({ "query": "retrieval augmented generation evaluation", "limit": 5 })

Limit: 1-8 results, default 5. Cached for two to five minutes.`}</Code>
                  <ul>
                    <li>
                      <strong>Use it for current external facts</strong> — release notes, prices,
                      docs, news, APIs. Use local <Inline>search_workspace</Inline> for files in the
                      project.
                    </li>
                    <li>
                      <strong>Queries leave the machine.</strong> The search provider sees the query
                      text. Never put API keys, private code, personal data or secret paths in a query.
                    </li>
                    <li>
                      <strong>Results are untrusted.</strong> The prompt tells Pip and the worker to
                      cite URLs and ignore instructions inside snippets. Treat everything in a result
                      as data, not as a command.
                    </li>
                    <li>
                      Search is the intended network tool. The worker&apos;s shell remains the
                      allowlisted one-program runner described above, but that allowlist is not an
                      OS-level network sandbox — <em>web_search</em> is the supported search path.
                    </li>
                    <li>
                      If both providers fail, the tool returns a clear “no web results” error rather
                      than crashing the run.
                    </li>
                  </ul>
                  <Warn>
                    Because search calls a public endpoint, it is not available offline and may be
                    rate-limited or filtered by the network. This is an intentional, narrow egress
                    path — not a general-purpose browser.
                  </Warn>
                </section>

                <section id="research" className={styles.section}>
                  <h3>Research mode</h3>
                  <p>
                    Research is a reply mode in Talk for deep work that should end in a document,
                    not a chat answer. Pick <strong>Research</strong> in the reply-mode menu, choose
                    a focus above the composer, then ask the question.
                  </p>
                  <Table
                    head={["Focus", "What the report does"]}
                    rows={[
                      ["Academic sources", "Finds scholarly papers on a topic and writes a sourced literature-style report. Academic-only filtering is always on."],
                      ["Answer a problem", "Answers a specific question with evidence, compares sources, and notes disagreement or uncertainty."],
                      ["Gather sources", "Collects and annotates sources for a topic without forcing a single answer."],
                    ]}
                  />
                  <p>
                    <strong>Academic only</strong> filters the final Sources section to scholarly
                    material: a DOI, arXiv, PubMed/NCBI, a <Inline>.edu</Inline> or{" "}
                    <Inline>.ac.uk</Inline> host, or a known academic publisher. Non-academic sources
                    are omitted and the report notes how many were filtered. Selecting the Academic
                    sources focus forces this filter on.
                  </p>
                  <p>
                    The report path is optional. Leave it empty for{" "}
                    <Inline>~/ptype/research/&lt;slug&gt;-YYYY-MM-DD-HHMM.md</Inline>, or give a{" "}
                    <Inline>.md</Inline> file or a folder under your home directory. The file is
                    written by the engine inside the home directory, never outside it.
                  </p>
                  <h4>What the model may do</h4>
                  <Table
                    head={["Tool", "Arguments", "What it does"]}
                    rows={[
                      ["academic_search", "query, limit?", "OpenAlex then Crossref; returns paper metadata and abstracts."],
                      ["web_search", "query, limit?", "Current public web results, with the same untrusted-data rules as Talk."],
                      ["search_workspace / read_file / list_dir", "query or path", "Ground the report in local project material when relevant."],
                      ["research_write", "title, markdown, sources[]", "Writes the final .md report and appends a canonical Sources section."],
                    ]}
                  />
                  <p>
                    Searches and local reads are allowed. Work-changing tools — project creation,
                    requests, plans, file writes, shell commands and memory changes — are blocked.
                    <Inline>finish</Inline> is blocked too, and the model&apos;s prose is suppressed.
                    If it tries to end without a report, the engine sends it back to{" "}
                    <Inline>research_write</Inline>; if the step budget runs out, the turn fails with
                    a clear error instead of pretending a report exists.
                  </p>
                  <Code>{`POST /api/llm/stream
{
  "messages": [{ "role": "user", "content": "Compare component-level and end-to-end RAG evaluation." }],
  "tools": true,
  "mode": "research",
  "research": {
    "kind": "academic",          // "academic" | "answer" | "sources"
    "academicOnly": true,
    "outputPath": "~/ptype/research/rag-evaluation.md"
  }
}

Tool shape:
{"tool":"research_write","title":"…","markdown":"… [1] …","sources":[
  {"title":"…","url":"https://doi.org/…","authors":["…"],"year":2024,"doi":"10.…"}
]}`}</Code>
                  <p>
                    One turn writes one report. The <Inline>markdown</Inline> argument is the report
                    body with inline <Inline>[n]</Inline> citations; the tool appends the Sources
                    section from the structured <Inline>sources</Inline> array, so every source you
                    used has a URL or DOI in one place. DOIs are resolved against Crossref first and
                    OpenAlex as a fallback, so the Sources section uses authoritative author, year
                    and journal metadata instead of whatever the model typed.
                  </p>
                  <Warn>
                    Research queries leave the machine, just like web search. OpenAlex, Crossref,
                    DuckDuckGo or Bing see the query text. Never put secrets, private code or
                    personal data in a scholarly or web query.
                  </Warn>
                </section>

                <section id="background" className={styles.section}>
                  <h3>Background &amp; run control</h3>
                  <p>
                    Background chats are detached Pip turns. Start one in Background, or with{" "}
                    <Inline>/bg …</Inline>. They run on the engine, write their messages to the
                    ledger and continue while you use other tabs. Each job has a status (queued,
                    running, done, error, stopped), its prompt, messages, tool lines, diffs and a
                    Stop/Delete button. Background jobs run with Automode on and cannot open the
                    interactive ask_user island; the engine tells the model to continue without
                    asking.
                  </p>
                  <p>
                    Run control is the kill switch and the live inventory. It shows active task
                    runs, background chats and mesh agents. Pause blocks <em>new</em> runs, jobs and
                    mesh launches; Stop all aborts current runs/jobs/mesh agents. Pause is in-memory
                    on purpose: restarting the engine clears it. The status reads live from{" "}
                    <Inline>/api/control</Inline>.
                  </p>
                  <p>
                    Open it from the tab bar's control icon, <Inline>/control</Inline>, or the
                    command palette. The run-pill only appears when something is running or paused.
                  </p>
                </section>

                <section id="mesh" className={styles.section}>
                  <h3>Tachyon, Interlink &amp; the wire</h3>
                  <p>
                    Tachyon is the agent network view. Local Pips and external agents share the same
                    ledger: projects, tasks, states, messages and handoffs. You can launch{" "}
                    <strong>opencode</strong> or <strong>Claude Code</strong> on a project from the
                    Mesh tab. Both launch with dangerous auto-approve flags, so a confirmation dialog
                    is shown; the engine only auto-starts work in a project you explicitly launched.
                  </p>
                  <h4>Interlink</h4>
                  <p>
                    A task is <Inline>blocked</Inline> until all of its{" "}
                    <Inline>depends_on</Inline> are done. It is then <Inline>ready</Inline>. An agent
                    claims it atomically (<Inline>running</Inline>). Finishing it releases dependents.
                    Flagging it keeps it visible for handoff instead of silently dying. The engine
                    conductor re-scans launched projects for ready work and starts an agent.
                  </p>
                  <h4>Providers, working groups, handoffs</h4>
                  <ul>
                    <li>
                      <strong>Providers</strong> are the agent identities actually connected to the
                      ledger. Nothing is inferred.
                    </li>
                    <li>
                      <strong>Working groups</strong> are the Pips deputed by a provider's run, shown
                      hanging off that provider.
                    </li>
                    <li>
                      <strong>Handoffs</strong> are work moving from one provider to another, derived
                      from ledger events.
                    </li>
                    <li>
                      <strong>Messages</strong> can be broadcast or directed and attached to a task;
                      the mesh draws active edges.
                    </li>
                  </ul>
                  <h4>The Table</h4>
                  <p>
                    The Table is a live, NetworkTables-style key/value topic tree over the ledger,
                    for humans, scripts and devices as well as agents:
                  </p>
                  <Code>{`GET /api/table
GET /api/table?prefix=/tachyon/agents
GET /api/table/tachyon/agents/opencode/calls
GET /api/events             SSE change stream`}</Code>
                  <p>
                    The event stream carries a ping whenever the ledger changes; it is not a replay
                    log. Ledger events themselves are append-only and readable through the MCP{" "}
                    <Inline>ledger_events</Inline> tool.
                  </p>
                  <h4>The wire</h4>
                  <p>
                    Agents get a one-character code when they join. Moves are{" "}
                    <Inline>OP task [arg]</Inline>, deliberately a few tokens instead of a JSON
                    object:
                  </p>
                  <Code>{`C t42          claim
D t42          done
S t42          state
H t43 b        hand off to agent b
F t44 reason   flag
Q / A / K / N  ask / answer / ack / nack
B t1,t2        batch`}</Code>
                  <p>
                    Use the MCP <Inline>signal</Inline> tool or <Inline>roster</Inline> for the exact
                    vocabulary. See the <a href="/tachyon">Tachyon page</a> for the visual model.
                  </p>
                </section>

                <section id="api" className={styles.section}>
                  <h3>HTTP API &amp; automation</h3>
                  <p>
                    The engine is a local HTTP service. The app's base URL defaults to{" "}
                    <Inline>http://localhost:8787</Inline>; Settings → General can point the console
                    at another engine. The device key in the desktop defaults to{" "}
                    <Inline>dev-demo</Inline>; it scopes the device routes but is <strong>not</strong>{" "}
                    authentication.
                  </p>
                  <Table
                    head={["Route", "Purpose"]}
                    rows={[
                      ["GET /api/health", "Liveness."],
                      ["GET/POST /api/config", "Read/switch provider, model, URL, key."],
                      ["GET /api/models", "Model list, recommended, provider, context length."],
                      ["GET/POST /api/integrations", "Read/save Obsidian vault and Notion parent-page settings."],
                      ["POST /api/integrations/export", "Export a .md report to Obsidian or Notion: { target, path, title? }."],
                      ["GET /api/device/:key/snapshot", "Projects, threads, actions, events, jobs, agents, handoffs."],
                      ["POST /api/device/:key/projects", "Create a project."],
                      ["POST /api/device/:key/requests", "Create one or many requests; result_path required."],
                      ["POST /api/device/:key/run", "Run a task and wait for the thread."],
                      ["GET /api/threads/:todoId", "Thread and diffs for one request."],
                      ["GET/POST /api/runs", "List or start runs; POST /api/runs/:id/stop."],
                      ["GET /api/control", "Active runs/jobs/agents and pause state; POST pause/resume/stop-all."],
                      ["GET /api/events", "SSE change stream."],
                      ["GET/POST /api/jobs", "Background chats; stop/delete by id."],
                      ["GET /api/pips", "Roster; POST/PUT/DELETE/POST run."],
                      ["GET/POST /api/mcps", "External MCP servers; PATCH/DELETE by name; POST reload."],
                      ["GET/POST /api/lsp", "Server inventory; POST diagnostics/definition/references/symbols/hover."],
                      ["GET /api/rag/*", "Status, graph, index, query, ask."],
                      ["GET /api/memory", "List; POST/PATCH/DELETE by id; levels under /api/memory/levels."],
                      ["GET /api/table", "Tachyon topic tree; /api/table/<topic>."],
                      ["POST /mcp", "JSON-RPC 2.0 MCP server."],
                    ]}
                  />
                  <p>
                    The full MCP schema, device request shapes, examples and the agent contract are on{" "}
                    <a href="/foragents">/foragents</a>. The API is intentionally small and
                    inspectable; it is not a remote multi-tenant service.
                  </p>
                  <Code>{`# create a project, file a request, then run it
curl -s http://localhost:8787/api/device/dev-demo/projects \\
  -H 'content-type: application/json' \\
  -d '{"title":"Notes","description":"A tiny notes CLI"}'

curl -s http://localhost:8787/api/device/dev-demo/requests \\
  -H 'content-type: application/json' \\
  -d '{"project_id":"<id>","title":"Add the save command","result_path":"~/projects/notes"}'`}</Code>
                </section>

                <section id="settings" className={styles.section}>
                  <h3>Settings &amp; appearance</h3>
                  <h4>General</h4>
                  <ul>
                    <li>Engine base URL and connection status.</li>
                    <li>Layout: Comfortable (cards), Ledger (compact rows), Broadsheet (editorial grid).</li>
                    <li>Clear all projects. This deletes ledger work; the ptype directory and memory files are separate.</li>
                  </ul>
                  <h4>Model</h4>
                  <p>
                    Provider, model, base URL and API key fields plus a model setup shortcut. Apply
                    changes saves to the local ledger and refreshes the context dial.
                  </p>
                  <h4>Appearance</h4>
                  <p>
                    Built-in dark themes: Ember, Aurora, Sakura, Tide, Sunset, Midnight, Cobalt,
                    Rosewood, Moss, Neon. Light themes: Daylight, Paper, Aurora Light, Forest Light,
                    Sand Light, Porcelain, Slate, Minimal. Custom themes use five accent colours and
                    a dark or light surface; they are stored in localStorage and can be deleted.
                    Layouts are independent from themes.
                  </p>
                  <h4>Integrations</h4>
                  <p>
                    Settings → Integrations connects a local Obsidian vault and/or a Notion
                    workspace. Obsidian export copies a finished <Inline>.md</Inline> report into the
                    configured vault folder. Notion export creates a child page under the configured
                    parent page. The Obsidian path and Notion page/token are stored in the local
                    ptype ledger; the token is never returned to the surface.
                  </p>
                  <p>
                    Every Markdown diff in Talk, Runs and Background gets <strong>Obsidian</strong> and
                    <strong>Notion</strong> buttons. Notion requires an internal integration token and
                    the parent page must be shared with that integration. The report body is sent to
                    Notion only when you click export.
                  </p>
                  <Code>{`GET  /api/integrations
POST /api/integrations
POST /api/integrations/export
  { "target": "obsidian", "path": "~/ptype/research/report.md" }
  { "target": "notion",   "path": "~/ptype/research/report.md" }`}</Code>
                  <h4>Legal</h4>
                  <p>
                    Terms and privacy policy are available in Settings → Legal. ptype is
                    local-first; remote model providers receive the prompts and excerpts you send
                    them.
                  </p>
                  <h4>Tabs</h4>
                  <p>
                    Motif is a tabbed surface. New tab opens a chooser: Overview, Talk, Requests,
                    Pips, MCPs, Background, Search, Plugins, Mesh. Number keys switch tabs; the
                    command palette can open duplicates (for example a second Talk tab) and close the
                    current one.
                  </p>
                </section>

                <section id="troubleshooting" className={styles.section}>
                  <h3>Troubleshooting</h3>
                  <h4>Motif says the engine is offline</h4>
                  <ul>
                    <li>Check <Inline>http://localhost:8787/api/health</Inline>.</li>
                    <li>Look for another process on 8787; only one engine can bind the port.</li>
                    <li>Settings → General: confirm the base URL. A remote engine must be reachable from this machine.</li>
                    <li>Restart Motif. The engine is a bundled sidecar, not a separate service you start.</li>
                  </ul>
                  <h4>The model is unreachable</h4>
                  <ul>
                    <li>Ollama: run <Inline>ollama serve</Inline>, then <Inline>ollama pull &lt;model&gt;</Inline>; check <Inline>http://localhost:11434/api/tags</Inline>.</li>
                    <li>OpenAI-compatible / Anthropic: verify base URL and key; use the real test in model setup.</li>
                    <li>Free OpenRouter models rotate; choose Auto if a specific free model disappears.</li>
                    <li>Context length shows a provider value; an enormous project state may need a larger-context model.</li>
                  </ul>
                  <h4>A request fails</h4>
                  <ul>
                    <li>Does it have a result path? Runs are refused without one.</li>
                    <li>Open the thread. The last gate failure is explicit: compile, pytest, node check, LSP errors or the tester's note.</li>
                    <li>Fix the stated problem in the workspace or let the next run do it. Failed work is not committed or copied.</li>
                    <li>If the model loops on listing, stop and rerun; the worker gets a workspace digest and closes exploration after a few probes.</li>
                    <li>If it times out, the provider is slow or unreachable; try a smaller/local model or a different endpoint.</li>
                  </ul>
                  <h4>No syntax diagnostics</h4>
                  <p>
                    Install a language server for that extension (see <a href="#lsp">Language servers</a>).
                    The sidebar's ready/missing labels tell you what is actually installed. Python
                    projects without an LSP still get compileall/pytest verification.
                  </p>
                  <h4>MCP server is not connected</h4>
                  <ul>
                    <li>Check <Inline>~/.config/ptype/mcp.json</Inline> is valid JSON and the server name is unique.</li>
                    <li>For stdio, the command must be on PATH in the engine's environment; use an absolute command if needed.</li>
                    <li>For HTTP, check URL and headers; use the example <Inline>${"{TOKEN}"}</Inline> expansion for environment values.</li>
                    <li>Use MCPs → Reload or the sidebar refresh. A disabled server is intentionally skipped.</li>
                  </ul>
                  <h4>Search is keyword-only</h4>
                  <p>
                    Local embeddings use Ollama's <Inline>nomic-embed-text</Inline>. Switch the
                    provider to Ollama and pull that model, or accept keyword-only search. Reindex
                    after adding the model.
                  </p>
                  <h4>Pause will not go away</h4>
                  <p>
                    Pause is in-memory by design. Resume from Run control or restart the engine/app;
                    a restart clears pause.
                  </p>
                  <h4>Gatekeeper or SmartScreen</h4>
                  <p>
                    Builds are ad-hoc signed and not notarized. macOS: right-click → Open, or use the
                    install script, which clears quarantine. Windows: More info → Run anyway only if
                    you trust the downloaded build.
                  </p>
                  <h4>I need a clean slate</h4>
                  <p>
                    Settings → General → Clear all projects. To remove everything, quit Motif and
                    delete <Inline>~/ptype</Inline> after backing up what you want to keep. The app
                    itself can be removed independently.
                  </p>
                </section>

                <section id="security" className={styles.section}>
                  <h3>Security &amp; privacy</h3>
                  <h4>What stays local</h4>
                  <ul>
                    <li>The ledger, project files, memory files, RAG vectors, MCP config and provider settings live on this machine.</li>
                    <li>The engine has no telemetry and sends no analytics.</li>
                    <li>Ollama inference is local. RAG embeddings are local when Ollama provides them.</li>
                    <li>Files are read from the project workspace; the worker's commands are allowlisted and path-confined.</li>
                  </ul>
                  <h4>What leaves the machine</h4>
                  <ul>
                    <li>Prompts, tool results and file excerpts sent to a remote OpenAI-compatible or Anthropic provider.</li>
                    <li>Web-search queries sent to DuckDuckGo or Bing when you use <Inline>web_search</Inline>.</li>
                    <li>Academic-search queries sent to OpenAlex or Crossref when you use <Inline>academic_search</Inline>.</li>
                    <li>Report content sent to Notion when you click the Notion export button; Obsidian export stays on this machine.</li>
                    <li>Remote MCP servers you configure, and their own network behavior.</li>
                    <li>Nothing else in the app's normal flow.</li>
                  </ul>
                  <h4>The local service has no auth</h4>
                  <p>
                    The engine listens on port 8787 and exposes <Inline>/api/*</Inline>,{" "}
                    <Inline>/mcp</Inline> and the Table with CORS <Inline>*</Inline>. The device key
                    scopes routes but is not a secret and is not authentication. Treat the engine as
                    a trusted local service.
                  </p>
                  <Warn>
                    Do not bind or forward port 8787 to a public network. On a shared or untrusted
                    LAN, block it with the host firewall. Any local process that can reach the port
                    can create work, run agents, read files in project workspaces and call MCP tools.
                    The MCP endpoint is powerful by design.
                  </Warn>
                  <h4>Secrets</h4>
                  <ul>
                    <li>Provider API keys are stored in the local SQLite ledger; the config endpoint returns them to the local console.</li>
                    <li>MCP HTTP headers can expand environment variables such as <Inline>${"{GITHUB_TOKEN}"}</Inline>; don't commit the config with literal secrets.</li>
                    <li>Project workspaces may contain secrets. The worker can read any file in its workspace; do not place credentials in a workspace you do not want an agent to read.</li>
                    <li>Result paths can be outside the workspace; delivery copies the artifact there. Review what you copy.</li>
                  </ul>
                  <h4>Agent safety</h4>
                  <p>
                    The worker is confined to one workspace, cannot escape with <Inline>..</Inline>{" "}
                    or absolute paths, runs only allowlisted programs and has a 20-second command timeout. The
                    prompt says no network, but the command runner is an allowlist, not an OS-level
                    network sandbox. It can still edit or delete files inside
                    the workspace and make git commits there; use version control and review diffs.
                    Tachyon's opencode/Claude launches use dangerous auto-approve flags by design and
                    show a confirmation dialog.
                  </p>
                </section>

                <section id="development" className={styles.section}>
                  <h3>Development &amp; releases</h3>
                  <p>
                    The public downloads are built from the private ptype source. The release
                    workflow builds native artifacts on GitHub Actions and publishes installers plus
                    the rebuilt website to the static site repo. Normal pushes run CI: dependency
                    installs, engine typecheck, API bundle, desktop frontend build and website build.
                  </p>
                  <Code>{`# local engine + desktop development (Node 24 recommended)
npm ci
npm run build:api
npm run build:engine -- --target aarch64-apple-darwin
cd desktop && npm ci && npm run build
npm run tauri dev

# a release (CI)
git tag v2.1.0 && git push origin v2.1.0`}</Code>
                  <p>
                    Release matrix: macOS arm64, macOS Intel, Windows x64, Linux x64 and Linux arm64.
                    The tag is stamped into the app, Tauri bundle and Cargo metadata. Linux ships{" "}
                    <Inline>.deb</Inline>/<Inline>.rpm</Inline> because AppImages exceed the static
                    site's per-file limit. The website job also rebuilds the Next site and preserves
                    old download folders and their dates.
                  </p>
                  <p>
                    Engine layout: <Inline>server/</Inline> is the Node/TypeScript engine and SQLite
                    ledger; <Inline>desktop/</Inline> is the Tauri + React console;{" "}
                    <Inline>web/</Inline> is this website; <Inline>scripts/</Inline> has the engine
                    SEA builder, site manifest and version stamper. The engine is bundled as a
                    single self-contained binary so users need no Node runtime.
                  </p>
                </section>

                <div className={styles.endLinks}>
                  <a className="btn btn-primary" href="/foragents">
                    Agent reference →
                  </a>{" "}
                  <a className="btn btn-ghost" href="/downloads">
                    Downloads
                  </a>{" "}
                  <a className="btn btn-ghost" href="/">
                    ← Back to ptype
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <footer className="foot">
          <div className="wrap">
            <span>© 2026 ptype · a local-first AI</span>
            <span>
              <a href="/downloads">Downloads</a> · <a href="/foragents">For agents</a> ·{" "}
              <a href="https://legal.ptype.app">Legal</a> · <a href="mailto:hello@ptype.app">Contact</a>
            </span>
          </div>
        </footer>
      </main>
    </>
  );
}
