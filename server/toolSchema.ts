/** OpenAI/Ollama-style function tools. The text-JSON contract in the prompts
 *  remains the fallback; these give providers that support tools a structured
 *  path that cannot leak a malformed blob into chat.
 *
 *  The surface is deliberately small. Every tool here is one effect the shell
 *  cannot produce on its own; everything else is a sequence of these. The RIST
 *  study measured a five-tool base as non-inferior to a 25-tool menu at 42%
 *  fewer tokens, so a tool earns its place only when nothing below can do the
 *  job: read, find, write, edit, run, fetch, look at the page, show it, ask.
 */
export interface NativeTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, unknown>;
      required?: string[];
      /** A call must satisfy one of these, when the tool takes either/or. */
      anyOf?: Array<{ required: string[] }>;
      additionalProperties?: boolean;
    };
  };
}

const str = (description: string) => ({ type: 'string', description });
const int = (description: string, minimum?: number, maximum?: number) => ({
  type: 'integer',
  description,
  ...(minimum === undefined ? {} : { minimum }),
  ...(maximum === undefined ? {} : { maximum }),
});
const bool = (description: string) => ({ type: 'boolean', description });
const pick = (values: string[], description?: string) => ({
  type: 'string',
  enum: values,
  ...(description ? { description } : {}),
});
/** A closed object: nested arguments are validated as strictly as the top. */
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const list = (items: unknown, description?: string) => ({
  type: 'array',
  items,
  ...(description ? { description } : {}),
});

function tool(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[] = [],
  anyOf?: Array<{ required: string[] }>,
): NativeTool {
  return {
    type: 'function',
    function: {
      name,
      description,
      parameters: {
        type: 'object',
        properties,
        required,
        ...(anyOf ? { anyOf } : {}),
        additionalProperties: false,
      },
    },
  };
}

/* ------------------------------------------------------------------ base */

const READ_FILE = tool(
  'read_file',
  'Read a file with line numbers, or list a directory. Read before you edit anything you have not seen.',
  {
    path: str('File or directory. Relative paths are from the workspace; absolute and ~/ work too.'),
    offset: int('First line, 1-based.', 1),
    limit: int('How many lines. Default 400.', 1, 2000),
  },
  ['path'],
);

const FIND = tool(
  'find',
  'Search inside files when pattern is set; list matching paths when only glob is set.',
  {
    pattern: str('Literal text or a regular expression. Leave it out to list paths instead.'),
    glob: str('A path glob such as **/*.ts — the file set, and a filter when pattern is set.'),
    max: int('Maximum results. Default 80 for matches, 200 for paths.', 1, 2000),
    ignore_case: bool('Case-insensitive content search.'),
  },
);

const WRITE_FILE = tool(
  'write_file',
  'Write one whole file. Use edit for a passage inside a file that already exists.',
  { path: str('File path.'), content: str('Full contents.') },
  ['path', 'content'],
);

const EDIT = tool(
  'edit',
  'Replace one exact piece of text in a file. Use this instead of rewriting a whole file.',
  {
    path: str('File path.'),
    old_string: str('The exact text to replace, whitespace included.'),
    new_string: str('What goes in its place.'),
    replace_all: bool('Replace every occurrence.'),
  },
  ['path', 'old_string', 'new_string'],
);

const RUN = tool(
  'run',
  'Run a shell command in the workspace and wait for it. Anything that does not finish — a dev server, a watcher, a long build — goes with background true: it returns at once with the job id, its pid and the path of its log, which you read with read_file and stop with kill.',
  {
    cmd: str('The command.'),
    cwd: str('Working directory. Defaults to the workspace.'),
    timeout_ms: int('Milliseconds before it is killed. Default 120000.', 1000, 600000),
    background: bool('Start it detached and return at once.'),
  },
  ['cmd'],
);

const FETCH = tool(
  'fetch',
  'Read one page as text, or search the web for current information. Pass url or query, not both.',
  {
    url: str('An http(s) page.'),
    query: str('Search text. Use it for anything newer than you are.'),
    format: pick(['markdown', 'text', 'html'], 'How a page comes back. Default markdown.'),
    limit: int('Results for a search. Default 5.', 1, 10),
  },
  [],
  [{ required: ['url'] }, { required: ['query'] }],
);

const CHECK_UI = tool(
  'check_ui',
  'Load a page in headless Chrome, screenshot it at each width, and report console errors, sideways overflow, broken images and CSS drift. You see the screenshots — judge the layout yourself.',
  {
    url: str('A page that is already running.'),
    path: str('A project file or folder to serve when nothing is running.'),
    viewports: str('Comma widths. Default 390,1440. One width means one look.'),
    full: bool('Capture the whole page, not just the first screen.'),
  },
  [],
  [{ required: ['url'] }, { required: ['path'] }],
);

const OPEN_SURFACE = tool(
  'open_surface',
  'Open a tab for the person: a terminal, a browser, or a file as markdown or code. Use it when the work is something they should look at.',
  {
    kind: pick(['terminal', 'browser', 'markdown', 'code'], 'markdown and code take path, browser takes url, terminal takes neither.'),
    path: str('File to open.'),
    url: str('Page to open.'),
    label: str('Tab title.'),
  },
  ['kind'],
);

/** One element, closed at every level. Children are described one level down,
 *  which covers the shapes worth drawing — a stack of panels holding bars and
 *  text. The engine renders a deeper tree than this, it just cannot describe
 *  it, so the model is not asked to go further. */
function elementSchema(depth: number): Record<string, unknown> {
  const properties: Record<string, unknown> = {
    type: pick(['stack', 'panel', 'progress', 'text', 'divider'], 'Which element this is.'),
    direction: pick(['vertical', 'horizontal'], 'Stack direction. Default vertical.'),
    gap: int('Space between stacked children, in pixels.', 0, 48),
    title: str('Panel title.'),
    subtitle: str('One line under a panel title.'),
    body: str('Panel paragraph.'),
    tone: pick(['default', 'accent', 'ok', 'warn', 'err'], 'Colour. Default ink.'),
    label: str('Progress label.'),
    value: int('How far the progress is.', 0),
    max: int('What the progress counts to. Default 100.', 1),
    note: str('One line under a progress bar.'),
    text: str('The words, for a text element.'),
    size: pick(['sm', 'md', 'lg'], 'Text size.'),
  };
  if (depth > 0) properties.children = list(elementSchema(depth - 1), 'Stack or panel children.');
  return { type: 'object', properties, required: ['type'], additionalProperties: false };
}

const RENDER = tool(
  'render',
  'Draw boxes and bars in the chat instead of a wall of text: panels, progress bars, and stacks of them. Use it for status, comparisons, a checklist or a plan. Prose belongs in a message; this is for the shape of the answer.',
  {
    label: str('Tab title.'),
    elements: list(elementSchema(1), 'What to draw, in order.'),
  },
  ['elements'],
);

const COMPUTER = tool(
  'computer',
  'Look at what is open on this Mac, or read what the person keeps in their apps: running apps, window titles, notes, reminders, calendar, unread mail, the front browser tab, or files by Spotlight query. Read-only. macOS asks for permission the first time an app is touched.',
  {
    action: pick(['apps', 'windows', 'notes', 'reminders', 'calendar', 'mail', 'browser', 'files'], 'Which thing to read.'),
    query: str('For files: a Spotlight query, e.g. "invoice pdf" or "kind:pdf modified:this week".'),
  },
  ['action'],
);

const ASK_USER = tool(
  'ask_user',
  'Ask the person a blocking question when a default would be wrong. The turn waits for their answer.',
  {
    questions: list(
      obj({ question: str('The question.'), options: list({ type: 'string' }, '2-4 short choices.') }, ['question']),
      'Usually one question.',
    ),
  },
  ['questions'],
);

const LOAD_SKILL = tool('load_skill', 'Load one skill by id: reusable instructions this app already has.', { name: str('Skill id.') }, ['name']);

const SPAWN_AGENT = tool(
  'spawn_agent',
  'Hand a self-contained job to a child agent and wait for its summary. Only for work that does not touch the files you are editing.',
  {
    task: str('The job, in plain words, that the child can finish alone.'),
    name: str('Optional short name.'),
    timeout_ms: int('How long to wait. Default 600000.', 1000, 1800000),
  },
  ['task'],
);

/* -------------------------------------------------------------- worker */

const FINISH = tool(
  'finish',
  'Finish only when the whole task exists and has been verified.',
  { summary: str('What changed, and the check that proved it.'), test: str('The verification command you ran.') },
  ['summary'],
);

const CHECKPOINT = tool(
  'checkpoint',
  'Save progress and the next concrete step for a task too long for one run.',
  { summary: str('What is done.'), next: str('The next step, specific enough to start cold.') },
  ['summary', 'next'],
);

/* ------------------------------------------------------------ research */

const ACADEMIC_SEARCH = tool(
  'academic_search',
  'Search OpenAlex for papers. Use it instead of fetch when the question is academic: it returns titles, authors, years, DOIs and abstracts.',
  { query: str('The question or topic, in words.'), limit: int('How many papers. Default 5.', 1, 25) },
  ['query'],
);

const RESEARCH_WRITE = tool(
  'research_write',
  'Write the research report: the finished markdown and every source used.',
  {
    title: str('Report title.'),
    markdown: str('The body, with inline [n] citations and no Sources section.'),
    sources: list(
      obj(
        {
          title: str('Source title.'),
          url: str('URL or DOI link.'),
          doi: str('DOI, when there is one.'),
          authors: list({ type: 'string' }, 'Author names.'),
          year: int('Year.', 1500, 2100),
        },
        ['title'],
      ),
      'Every source cited, in order.',
    ),
  },
  ['title', 'markdown', 'sources'],
);

/* --------------------------------------------------------------- surface */

/** The named tools, once each. A surface is a list of these names. */

/** Compute over what the turn has already read. No filesystem, no process —
 *  JSON, fetch and the standard built-ins only. */
const EXECUTE = tool(
  'execute',
  'Run JavaScript with JSON, Math, Date, fetch and console; no filesystem and no process. Use it to compute over data you have already read.',
  {
    code: str('The JavaScript to run. console.log output comes back as the result.'),
    timeout_ms: int('How long it may run, in milliseconds.', 1),
  },
  ['code'],
);

const MEMORY_READ = tool(
  'memory_read',
  'Read the agent notes that survived earlier runs. Search by query, or leave it out for the pinned ones.',
  {
    query: str('What to look for.'),
    scope: str('global or project.'),
    project_id: str('Limit to one project.'),
  },
);

const MEMORY_CREATE = tool(
  'memory_create',
  'Keep one durable note about this project or the person, so a later run does not have to work it out again.',
  {
    text: str('The note, one or two sentences.'),
    kind: str('fact, decision, preference or gotcha.'),
    scope: str('global or project.'),
    project_id: str('The project it belongs to.'),
  },
  ['text'],
);

const MEMORY_WRITE = tool(
  'memory_write',
  'Correct an existing note by id.',
  {
    id: str('The memory id.'),
    text: str('The replacement text.'),
    kind: str('fact, decision, preference or gotcha.'),
  },
  ['id'],
);

const MEMORY_DELETE = tool(
  'memory_delete',
  'Forget one note by id.',
  { id: str('The memory id.') },
  ['id'],
);

const DEBUG = tool(
  'debug',
  'Run a program under a debugger and look at it while it runs: pause on a line, step, and read the values that are actually there. Start it first; it pauses at the entry or the first breakpoint.',
  {
    op: pick(
      ['start', 'break', 'continue', 'step', 'vars', 'eval', 'stop'],
      'start runs the program, break sets breakpoints, continue and step resume, vars reads the locals, eval evaluates an expression, stop ends the session.',
    ),
    path: str('The file to run (start) or to put a breakpoint in (break).'),
    line: int('Line for a breakpoint.', 1),
    lines: str('Comma-separated lines, when you need more than one breakpoint.'),
    expr: str('Expression to evaluate, for op eval.'),
    kind: pick(['over', 'into', 'out'], 'How far one step goes, for op step.'),
    argv: str('Program arguments for start, space-separated.'),
    stop_on_entry: bool('Pause before the first line instead of running to a breakpoint.'),
  },
  ['op'],
);

const CATALOG = new Map<string, NativeTool>(
  [
    READ_FILE,
    FIND,
    WRITE_FILE,
    EDIT,
    RUN,
    FETCH,
    CHECK_UI,
    OPEN_SURFACE,
    RENDER,
    COMPUTER,
    ASK_USER,
    LOAD_SKILL,
    SPAWN_AGENT,
    FINISH,
    CHECKPOINT,
    ACADEMIC_SEARCH,
    RESEARCH_WRITE,
    EXECUTE,
    MEMORY_READ,
    MEMORY_CREATE,
    MEMORY_WRITE,
    MEMORY_DELETE,
    DEBUG,
  ].map((t) => [t.function.name, t]),
);

/** Talk reads, changes, runs, fetches, looks at the page and shows it. That is
 *  the whole agent. The worker adds the two task verbs; research adds the
 *  report writer. Nothing here is a project or a request: those are gone. */
const SURFACES = {
  talk: ['read_file', 'find', 'write_file', 'edit', 'run', 'debug', 'fetch', 'check_ui', 'open_surface', 'render', 'computer', 'ask_user', 'load_skill', 'spawn_agent'],
  worker: ['read_file', 'find', 'write_file', 'edit', 'run', 'fetch', 'check_ui', 'open_surface', 'render', 'computer', 'load_skill', 'finish', 'checkpoint'],
  research: ['read_file', 'find', 'write_file', 'edit', 'run', 'fetch', 'academic_search', 'check_ui', 'open_surface', 'render', 'ask_user', 'load_skill', 'spawn_agent', 'research_write'],
  /** Chat: the web, memory and a drawing board. Nothing touches the disk. */
  chat: ['fetch', 'memory_read', 'memory_create', 'memory_write', 'memory_delete', 'render', 'ask_user'],
  /** Plan mode reviews; it never changes the project. */
  plan: ['read_file', 'find', 'fetch', 'ask_user', 'load_skill', 'execute', 'memory_read', 'memory_create', 'memory_write', 'memory_delete'],
} as const satisfies Record<string, readonly string[]>;

/** A name in a surface that is not in the catalog is a bug, not a filter:
 *  silently dropping it is how open_surface disappeared from talk. */
function build(names: readonly string[]): NativeTool[] {
  return names.map((name) => {
    const found = CATALOG.get(name);
    if (!found) throw new Error(`tool surface names a tool that does not exist: ${name}`);
    return found;
  });
}

export const CORE_TOOLS: NativeTool[] = build(SURFACES.talk);

export function nativeTools(kind: 'talk' | 'worker' | 'research' | 'plan' | 'chat'): NativeTool[] {
  return kind === 'talk' ? CORE_TOOLS : build(SURFACES[kind]);
}

/** Native tool args are already an object; map them onto the text-call shape. */
export function toolCallFromNative(name: string, args: unknown): { tool: string; [key: string]: unknown } {
  const input = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
  return { tool: name, ...input };
}

/** Two tools that are one capability. `find` picks a content search or a path
 *  listing from its arguments; `fetch` picks a page or a search. Dispatch keeps
 *  the separate implementations, and a text call that still names the old tool
 *  keeps working. */
export function normalizeCall<T extends { tool?: string }>(call: T | null): T | null {
  if (!call || !call.tool) return call;
  const any = call as Record<string, unknown>;
  if (call.tool === 'find') {
    const pattern = typeof any.pattern === 'string' ? any.pattern.trim() : '';
    return pattern
      ? ({ ...call, tool: 'grep' } as T)
      : ({ ...call, tool: 'glob', pattern: typeof any.glob === 'string' && any.glob.trim() ? any.glob : '**/*' } as T);
  }
  if (call.tool === 'fetch') {
    if (typeof any.url === 'string' && any.url.trim()) return { ...call, tool: 'webfetch' } as T;
    if (typeof any.query === 'string' && any.query.trim()) return { ...call, tool: 'web_search' } as T;
    return { ...call, tool: 'webfetch' } as T;
  }
  /* run takes cwd; the older call shape called it path. */
  if (call.tool === 'run' && typeof any.cwd === 'string' && any.cwd.trim() && !any.path) {
    return { ...call, path: any.cwd } as T;
  }
  return call;
}
