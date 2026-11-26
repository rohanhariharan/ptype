import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "ptype Docs",
  description:
    "The manual for Typecode: install, first run, chats, verification, rewinding, context, tools, models, memory, MCP and the local API.",
  alternates: { canonical: "/docs" },
  robots: { index: true, follow: true },
};

const INDEX: [string, string][] = [
  ["install", "Install"],
  ["first-run", "First run"],
  ["chats", "Chats and folders"],
  ["keys", "Keys"],
  ["verification", "Verification"],
  ["asking", "Questions"],
  ["rewind", "Rewind"],
  ["context", "Context"],
  ["tools", "Tools"],
  ["models", "Models"],
  ["memory", "Memory and search"],
  ["api", "MCP and the API"],
  ["security", "Security"],
  ["licence", "Licence"],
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
                Typecode runs in your terminal: one Go binary, and an engine it starts when you run
                it. The binary finds the engine beside itself, so there is nothing to configure.
              </p>
              <p>
                A Homebrew formula is written and tested; it goes public with the first signed
                release. Until then, build it from source, which takes a minute:
              </p>
              <pre>
                <code>
                  {`git clone https://github.com/rohanhariharan/ptype\ncd ptype\nnpm install && npm run build:api\nmake -C controller install`}
                </code>
              </pre>
              <p>
                Building needs Go, and Node 22 or 24 — the engine is a Node bundle. Running it needs
                Node on <code>PATH</code> too, because the terminal application launches the engine
                with it.
              </p>
              <pre>
                <code>{"typecode .          # work in this folder\ntypecode init      # choose a model and permissions"}</code>
              </pre>
              <p>
                macOS is what is tested today. A signed install is coming; the old desktop app is{" "}
                <a href="/why">withdrawn for now</a>.
              </p>

              <h2 id="first-run">First run</h2>
              <p>
                <code>typecode init</code> opens a seven page panel: what this machine has, which
                model to use, whether it may change files without asking, which tools are installed,
                and an optional project brief. It writes <code>~/.config/ptype/settings.json</code>{" "}
                and nothing else, and it is safe to run again — it opens with your current answers
                filled in.
              </p>
              <p>
                A model is checked before it is saved: Ollama gets a real one-token call, and a hosted
                key is checked against the provider&rsquo;s model list. A key that has never been used
                is a guess, and the panel does not save guesses.
              </p>
              <p>
                <code>typecode init --yes</code> skips the panel for a script, and{" "}
                <code>--brief</code> lets it write <code>TYPECODE.md</code> in the current repository.
              </p>

              <h2 id="chats">Chats and folders</h2>
              <p>
                You run Typecode in a folder, and that folder is the workspace: relative paths
                resolve there, and new files belong there. Each conversation is a chat with its own
                transcript, list of open work, and record of what changed.
              </p>
              <ul>
                <li>
                  <code>/sessions</code> browses every chat on the machine, filters by title as you
                  type, and searches inside the messages with <code>ctrl+f</code>.
                </li>
                <li>
                  <code>ctrl+r</code> renames the selected chat, <code>ctrl+d</code> deletes it.
                </li>
                <li>
                  The chats rail (<code>ctrl+b</code>) keeps recent conversations beside the prompt;
                  it reopens the way you left it.
                </li>
              </ul>

              <h2 id="keys">Keys</h2>
              <p>The terminal has more in it than a prompt. These are the ones worth knowing:</p>
              <pre>
                <code>{`enter          send
shift+enter    newline in the message (ctrl+j always works)
ctrl+enter     queue the message for when this turn ends
ctrl+o         auto / build / plan
ctrl+b         chats rail
ctrl+r         diff and agents rail
esc esc        stop the current turn
click          a message, to rewind to it
/compact       fold the conversation into a brief
/settings      theme, provider, endpoint, key, notify, panel  (ctrl+,)
               surface: solid or glass
/theme         colour scheme: Dracula, Nord, Gruvbox and eight more
/doctor        what is installed, and what is not
/sessions      search and reopen a chat`}</code>
              </pre>

              <h2 id="verification">Verification</h2>
              <p>
                A written file is not a finished one. Before a turn counts as finished, Typecode runs
                the checks the project supports: the test command, the build, language server
                diagnostics, and a headless browser at 390 and 1440 for anything that renders.
              </p>
              <p>
                Running a check and passing one are recorded separately. An answer that says “the
                build passes” after a build that failed is corrected in the same breath, and a claim
                nobody checked is marked unverified rather than left standing.
              </p>
              <p>
                The gate has three levels: <code>off</code>, <code>label</code> (retry once, then say
                so), and <code>enforce</code> (do not finish unverified). It is per request, and the
                setup panel writes the default to <code>~/.config/ptype/tui.json</code>.
              </p>

              <h2 id="asking">Questions</h2>
              <p>
                When a decision belongs to you, the turn stops and puts the question on screen with
                its options. The composer keeps working, so an answer can be an option or a sentence
                of your own. Nothing else in the conversation proceeds while it waits.
              </p>
              <p>
                This is the difference between a turn that waits and a turn that ends: a model that
                writes its questions as prose and stops has ended, and nothing is listening. That is
                why the prompt tells it to ask with the tool, and why a turn that forgets is asked
                once more before it can finish.
              </p>

              <h2 id="rewind">Rewind</h2>
              <p>
                Every message can be rewound to. Going back cuts the conversation at that point and
                restores every file written since, from the record the engine kept while editing.
                The conversation forks to a new chat, so the old transcript stays in the browser.
              </p>
              <p>
                A file whose earlier state was too large to keep is reported rather than silently
                skipped.
              </p>

              <h2 id="context">Context</h2>
              <p>
                The bar under the prompt is the window: what the last call carried, against the size
                the provider reports, with the share the provider served from its prompt cache. The
                panel beside it splits the same number three ways — the fixed base, the conversation,
                and tool output.
              </p>
              <p>
                <code>/compact</code> folds the conversation into a brief and continues from it, so a
                long session does not quietly grow until the model forgets the top of it. The full
                transcript stays in the browser.
              </p>

              <h2 id="tools">Tools</h2>
              <p>
                The agent has a small surface on purpose: read, find, write, edit, run, debug, fetch,
                look at the page, ask, and load a skill. Everything else is a sequence of those.
              </p>
              <ul>
                <li>
                  <strong>run</strong> is asynchronous and streams. A long command does not freeze
                  the interface, and stopping the turn kills the process.
                </li>
                <li>
                  <strong>debug</strong> speaks the Debug Adapter Protocol: a breakpoint, a step, the
                  locals, and an expression, for Python and for anything with <code>lldb-dap</code>.
                </li>
                <li>
                  <strong>check_ui</strong> loads a page in headless Chrome and reports console
                  errors, overflow, broken images and layout drift.
                </li>
                <li>
                  <strong>spawn_agent</strong> hands an independent job to a subagent and returns its
                  summary. Background shell jobs keep running after a turn, with an indicator under
                  the prompt.
                </li>
                <li>
                  <strong>MCP</strong> tools attach from other servers, and are namespaced so they do
                  not collide.
                </li>
              </ul>

              <h2 id="models">Models</h2>
              <p>Any of these work, one choice per machine:</p>
              <ul>
                <li>Ollama, running on your machine.</li>
                <li>Any endpoint that speaks the OpenAI API.</li>
                <li>Anthropic.</li>
              </ul>
              <p>
                Thinking effort runs from off to deep, and is off by default: a reasoning budget is
                paid again at every step of a turn, which is how a small task becomes a slow one. The
                context meter and the prompt cache report what each call actually cost.
              </p>
              <p>
                Reply modes are <strong>auto</strong> (plan and carry it out), <strong>build</strong>{" "}
                (ask before touching the machine) and <strong>plan</strong> (read and search, never
                write or run). Plan mode can still use the language server, search, fetch, run
                JavaScript and ask you questions.
              </p>

              <h2 id="memory">Memory and search</h2>
              <p>
                Memory is a set of notes you can open and read. Notes are scoped to the whole machine,
                or to one project. The agent keeps them with <code>memory_create</code> and reads them
                back with <code>memory_read</code>.
              </p>
              <p>
                Local search returns passages with the path and line they came from, so a claim can be
                checked rather than trusted. Web search and academic search go through OpenAlex and
                Crossref, and neither needs a key.
              </p>
              <p>
                Research mode writes one report with every source at the bottom, by default into{" "}
                <code>~/ptype/research/</code>.
              </p>

              <h2 id="api">MCP and the API</h2>
              <p>
                The engine listens on your machine only, and starts itself when you run{" "}
                <code>typecode</code>. There is no cloud in the path.
              </p>
              <pre>
                <code>{`Base URL   http://localhost:8787
Health     GET  /api/health
Models     GET  /api/models
MCP        POST /mcp   (JSON-RPC 2.0 over HTTP)
Chat       POST /api/llm/stream   (server-sent events)`}</code>
              </pre>
              <p>To let another agent drive Typecode, point its MCP client at the endpoint:</p>
              <pre>
                <code>{`{"mcpServers":{"ptype":{"url":"http://localhost:8787/mcp"}}}`}</code>
              </pre>
              <p>
                Typecode is also an MCP client, so outside tools and data sources can be attached to
                it. <code>/doctor</code> in the chat reports what answered, and what did not.
              </p>
              <p>
                Projects live under <code>~/ptype/</code>. The database is at{" "}
                <code>~/.local/share/typecode/ptype.db</code>, and settings, skills and MCP servers
                are under <code>~/.config/ptype/</code>.
              </p>

              <h2 id="security">Security</h2>
              <p>
                There is no account and no telemetry. Nothing leaves the machine unless you send it
                somewhere.
              </p>
              <ul>
                <li>Your model provider receives the prompts you send it.</li>
                <li>Web and academic search send the query you typed.</li>
                <li>Every tool that changes something is one the agent was offered; plan mode is not offered any.</li>
              </ul>
              <p>
                The local API has no authentication and allows any origin, because it is a trusted
                service on your own machine. Keep port 8787 off the network. Anything that can reach
                that port can run the agent.
              </p>

              <h2 id="licence">Licence</h2>
              <p>
                Typecode is free for one person on one machine, and everything that runs locally is
                included. If you already have a licence key, it is checked on your machine, with no
                account and no phone home.
              </p>
              <p>
                The free download is licensed for personal use only. Using it at work needs a
                separate licence, which is issued by hand. Write to{" "}
                <a href="mailto:hello@ptype.app">hello@ptype.app</a> for that.
              </p>
              <p>
                The full licence is on <a href="/legal">the legal page</a>.
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
