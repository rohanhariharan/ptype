/**
 * DAP — the Debug Adapter Protocol.
 *
 * LSP gave the agent the ability to read code; this gives it the ability to
 * watch code run. Without it, a failing program is diagnosed by re-running it
 * with print statements and guessing which theory is right. With it, the agent
 * sets a breakpoint on the line that actually broke and reads the values that
 * are actually there.
 *
 * The shape is the same as lsp.ts — spawn an adapter, speak JSON-RPC over its
 * stdio — because that is what the protocol is designed for: one client, every
 * language, adapters written by other people.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, extname } from 'node:path';

export interface DapAdapter {
  language: string;
  command: string;
  args: string[];
  /** How the adapter is installed, for the error when it is not. */
  install: string;
  /** A shell command that exits 0 when the adapter is actually usable. The
   *  interpreter existing is not the same as the adapter being importable. */
  probe: string;
}

/**
 * Only stdio adapters here. debugpy and lldb-dap speak DAP on stdin/stdout;
 * dlv's DAP server is TCP-only, so Go needs the listen path before it can
 * join. The registry is a plain map so that is a one-line addition.
 */
const REGISTRY: Record<string, DapAdapter> = {
  python: {
    language: 'python', command: 'python3', args: ['-m', 'debugpy.adapter'],
    install: 'pip install debugpy',
    probe: 'python3 -c "import debugpy"',
  },
  c: {
    language: 'c', command: 'lldb-dap', args: [],
    install: 'comes with the LLVM toolchain (lldb-dap)',
    probe: 'lldb-dap --version',
  },
  cpp: {
    language: 'cpp', command: 'lldb-dap', args: [],
    install: 'comes with the LLVM toolchain (lldb-dap)',
    probe: 'lldb-dap --version',
  },
  rust: {
    language: 'rust', command: 'lldb-dap', args: [],
    install: 'comes with the LLVM toolchain (lldb-dap)',
    probe: 'lldb-dap --version',
  },
};

const EXTENSIONS: Record<string, string> = {
  '.py': 'python',
  '.c': 'c',
  '.cc': 'cpp',
  '.cpp': 'cpp',
  '.cxx': 'cpp',
  '.rs': 'rust',
};

/** PTYPE_DAP_PYTHON="node /path/to/adapter.mjs" overrides a command, which is
 *  how a machine without debugpy — or a test — points at something else. */
function override(language: string): DapAdapter | null {
  const raw = process.env[`PTYPE_DAP_${language.toUpperCase()}`]?.trim();
  if (!raw) return null;
  const [command, ...args] = raw.split(/\s+/);
  const base = REGISTRY[language];
  return {
    language,
    command,
    args,
    install: base?.install ?? 'set by PTYPE_DAP_' + language.toUpperCase(),
    probe: base?.probe ?? `which ${command}`,
  };
}

export function adapterFor(path: string): { adapter?: DapAdapter; error?: string } {
  const language = EXTENSIONS[extname(path).toLowerCase()];
  if (!language) {
    return { error: `no debug adapter for ${extname(path) || 'that'} files — known: ${Object.keys(EXTENSIONS).join(', ')}` };
  }
  const adapter = override(language) ?? REGISTRY[language];
  return { adapter };
}

export interface DapStop {
  state: 'paused' | 'exited' | 'error';
  reason: string;
  file?: string;
  line?: number;
  text?: string;
  output: string;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/**
 * One debug session, one adapter process. The protocol is line-framed with a
 * Content-Length header, which is the only part of DAP that has to be parsed
 * by hand.
 */
class Session {
  private child: ChildProcess;
  private seq = 1;
  private pending = new Map<number, Pending>();
  private buffer = Buffer.alloc(0);
  private events: Array<{ event: string; body: unknown }> = [];
  private output: string[] = [];
  private waiter: (() => void) | null = null;
  private breakpoints = new Map<string, number[]>();
  private threadId = 1;
  ended = false;
  exitCode: number | null = null;

  constructor(adapter: DapAdapter, cwd: string) {
    this.child = spawn(adapter.command, adapter.args, {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });
    // The adapter is a child of a long-lived server: it must not be able to
    // hold the engine open, and it is killed when the session ends.
    this.child.unref();
    this.child.stdout?.on('data', (chunk: Buffer) => this.read(chunk));
    this.child.stderr?.on('data', (chunk: Buffer) => this.log(chunk.toString('utf8')));
    this.child.on('exit', (code) => {
      this.ended = true;
      this.exitCode = code;
      this.push({ event: 'terminated', body: { exitCode: code } });
      for (const [, p] of this.pending) p.reject(new Error('debug adapter exited'));
      this.pending.clear();
    });
    this.child.on('error', (err) => {
      this.ended = true;
      this.push({ event: 'error', body: { message: err.message } });
    });
  }

  private log(text: string) {
    const line = text.trim();
    if (line) this.output.push(line);
    if (this.output.length > 200) this.output.splice(0, this.output.length - 200);
  }

  /** Walk the buffer for complete Content-Length framed messages. */
  private read(chunk: Buffer) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const header = this.buffer.subarray(0, headerEnd).toString('utf8');
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.buffer = this.buffer.subarray(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) return;
      const body = this.buffer.subarray(start, start + length).toString('utf8');
      this.buffer = this.buffer.subarray(start + length);
      try {
        this.dispatch(JSON.parse(body));
      } catch {
        /* a malformed message must not kill the session */
      }
    }
  }

  private dispatch(message: {
    type?: string;
    seq?: number;
    request_seq?: number;
    success?: boolean;
    message?: string;
    event?: string;
    body?: unknown;
  }) {
    if (message.type === 'response') {
      const pending = this.pending.get(Number(message.request_seq));
      if (!pending) return;
      this.pending.delete(Number(message.request_seq));
      if (message.success === false) pending.reject(new Error(message.message ?? 'debug adapter refused the request'));
      else pending.resolve(message.body);
      return;
    }
    if (message.type === 'event' && message.event) this.push({ event: message.event, body: message.body });
  }

  private push(event: { event: string; body: unknown }) {
    if (event.event === 'output') {
      const body = event.body as { output?: string } | undefined;
      if (body?.output) this.log(body.output);
    }
    this.events.push(event);
    this.waiter?.();
    this.waiter = null;
  }

  request(command: string, args: unknown = {}, timeoutMs = 15_000): Promise<unknown> {
    if (this.ended) return Promise.reject(new Error('debug session has ended'));
    const seq = this.seq++;
    const payload = JSON.stringify({ seq, type: 'request', command, arguments: args });
    this.child.stdin?.write(`Content-Length: ${Buffer.byteLength(payload, 'utf8')}\r\n\r\n${payload}`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        reject(new Error(`debug adapter did not answer ${command} within ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);
      this.pending.set(seq, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    });
  }

  /** Wait for one event by name, consuming everything before it. */
  async waitFor(names: string[], timeoutMs = 20_000): Promise<{ event: string; body: unknown }> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const at = this.events.findIndex((e) => names.includes(e.event));
      if (at >= 0) {
        const [found] = this.events.splice(at, 1);
        return found;
      }
      if (this.ended) {
        const terminated = this.events.find((e) => e.event === 'terminated');
        if (terminated) return terminated;
        throw new Error('debug session ended while waiting');
      }
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`no ${names.join(' / ')} event in ${Math.round(timeoutMs / 1000)}s`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(left, 250));
        this.waiter = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
  }

  takeOutput(): string {
    const text = this.output.join('').trim();
    this.output = [];
    return text.length > 4_000 ? `${text.slice(0, 4_000)}\n… (output truncated)` : text;
  }

  rememberBreakpoints(path: string, lines: number[]) {
    this.breakpoints.set(path, lines);
  }

  addBreakpoint(path: string, line: number) {
    const lines = this.breakpoints.get(path) ?? [];
    if (!lines.includes(line)) lines.push(line);
    this.breakpoints.set(path, lines);
  }

  async applyBreakpoints(): Promise<void> {
    for (const [path, lines] of this.breakpoints) {
      await this.request('setBreakpoints', {
        source: { path },
        breakpoints: lines.map((line) => ({ line })),
      });
    }
  }

  setThread(id: number) {
    this.threadId = id;
  }

  getThread(): number {
    return this.threadId;
  }

  kill() {
    this.ended = true;
    try {
      this.child.kill('SIGTERM');
      setTimeout(() => this.child.kill('SIGKILL'), 1_500).unref?.();
    } catch {
      /* already gone */
    }
  }
}

let current: Session | null = null;
let currentPath = '';
let currentAdapter: DapAdapter | null = null;

export function sessionInfo(): { running: boolean; program: string; adapter: string } {
  return {
    running: Boolean(current) && !current?.ended,
    program: currentPath,
    adapter: currentAdapter ? `${currentAdapter.command} ${currentAdapter.args.join(' ')}`.trim() : '',
  };
}

export function stopSession(): string {
  if (!current) return 'no debug session is running';
  const program = currentPath;
  current.kill();
  current = null;
  currentPath = '';
  currentAdapter = null;
  return `stopped debugging ${basename(program)}`;
}

/** Turn a stop event into the sentence the model reads. */
async function status(session: Session, event: { event: string; body: unknown }): Promise<DapStop> {
  const output = session.takeOutput();
  if (event.event === 'terminated') {
    const body = event.body as { exitCode?: number } | undefined;
    return {
      state: 'exited',
      reason: `exited with code ${body?.exitCode ?? 0}`,
      output,
    };
  }
  if (event.event === 'error') {
    const body = event.body as { message?: string } | undefined;
    return { state: 'error', reason: body?.message ?? 'the debug adapter failed', output };
  }
  const body = event.body as { reason?: string; threadId?: number } | undefined;
  if (body?.threadId) session.setThread(body.threadId);

  // Where it stopped: the top frame of the stopped thread.
  let file: string | undefined;
  let line: number | undefined;
  try {
    const frames = (await session.request('stackTrace', {
      threadId: session.getThread(),
      startFrame: 0,
      levels: 1,
    })) as { stackFrames?: Array<{ source?: { path?: string }; line?: number }> } | undefined;
    const top = frames?.stackFrames?.[0];
    file = top?.source?.path;
    line = top?.line;
  } catch {
    /* a stop without a frame is still a stop */
  }

  return {
    state: 'paused',
    reason: body?.reason ?? 'paused',
    file,
    line,
    output,
  };
}

export interface StartOptions {
  program: string;
  cwd: string;
  args?: string[];
  stopOnEntry?: boolean;
  /** Breakpoints to set before the program starts. */
  breaks?: Array<{ path: string; line: number }>;
}

export async function start(options: StartOptions): Promise<DapStop> {
  if (current && !current.ended) {
    return { state: 'error', reason: 'a debug session is already running — stop it first', output: '' };
  }
  const found = adapterFor(options.program);
  if (!found.adapter) return { state: 'error', reason: found.error ?? 'no adapter', output: '' };
  const adapter = found.adapter;

  if (!existsSync(options.program)) {
    return { state: 'error', reason: `no such file: ${options.program}`, output: '' };
  }

  const session = new Session(adapter, options.cwd);
  current = session;
  currentPath = options.program;
  currentAdapter = adapter;

  try {
    await session.request('initialize', {
      clientID: 'ptype',
      clientName: 'proto Engine',
      adapterID: adapter.language,
      linesStartAt1: true,
      columnsStartAt1: true,
      pathFormat: 'path',
      supportsRunInTerminalRequest: false,
    });

    for (const brk of options.breaks ?? []) session.addBreakpoint(brk.path, brk.line);

    // debugpy sends `initialized` after launch; lldb-dap sends it after
    // initialize. Both are handled by arming the waiter before either.
    const initialized = session.waitFor(['initialized', 'error'], 10_000);
    await session.request('launch', {
      program: options.program,
      cwd: options.cwd,
      args: options.args ?? [],
      stopOnEntry: Boolean(options.stopOnEntry),
      console: 'internalConsole',
      justMyCode: false,
    });
    await initialized;
    await session.applyBreakpoints();
    await session.request('configurationDone');

    const stop = await session.waitFor(['stopped', 'terminated', 'error'], 25_000);
    const result = await status(session, stop);
    if (result.state === 'exited' || result.state === 'error') {
      session.kill();
      current = null;
      currentPath = '';
      currentAdapter = null;
    }
    return result;
  } catch (err) {
    stopSession();
    return { state: 'error', reason: (err as Error).message, output: '' };
  }
}

export async function setBreakpoints(path: string, lines: number[]): Promise<string> {
  if (!current) return 'no debug session is running — start one first';
  current.rememberBreakpoints(path, lines);
  try {
    const reply = (await current.request('setBreakpoints', {
      source: { path },
      breakpoints: lines.map((line) => ({ line })),
    })) as { breakpoints?: Array<{ verified?: boolean; line?: number }> } | undefined;
    const listed = (reply?.breakpoints ?? []).filter((b) => b.verified !== false).map((b) => b.line);
    const shown = listed.length === lines.length && listed.every((l, i) => l === lines[i]);
    return shown
      ? `breakpoint${lines.length === 1 ? '' : 's'} set at ${basename(path)}:${lines.join(', ')}`
      : `breakpoints at ${basename(path)}:${lines.join(', ')} (the adapter reports ${listed.length} usable)`;
  } catch (err) {
    return `could not set breakpoints: ${(err as Error).message}`;
  }
}

async function resume(command: 'continue' | 'next' | 'stepIn' | 'stepOut', args: Record<string, unknown>): Promise<DapStop> {
  if (!current) return { state: 'error', reason: 'no debug session is running', output: '' };
  const session = current;
  try {
    await session.request(command, args);
    const stop = await session.waitFor(['stopped', 'terminated', 'error'], 25_000);
    const result = await status(session, stop);
    if (result.state === 'exited' || result.state === 'error') {
      session.kill();
      current = null;
      currentPath = '';
      currentAdapter = null;
    }
    return result;
  } catch (err) {
    return { state: 'error', reason: (err as Error).message, output: session.takeOutput() };
  }
}

export function resumeContinue(): Promise<DapStop> {
  if (!current) return Promise.resolve({ state: 'error', reason: 'no debug session is running', output: '' });
  return resume('continue', { threadId: current.getThread() });
}

export function step(kind: 'over' | 'into' | 'out'): Promise<DapStop> {
  if (!current) return Promise.resolve({ state: 'error', reason: 'no debug session is running', output: '' });
  const command = kind === 'into' ? 'stepIn' : kind === 'out' ? 'stepOut' : 'next';
  return resume(command, { threadId: current.getThread() });
}

export async function variables(): Promise<string> {
  if (!current) return 'no debug session is running';
  const session = current;
  try {
    const frames = (await session.request('stackTrace', {
      threadId: session.getThread(),
      startFrame: 0,
      levels: 1,
    })) as { stackFrames?: Array<{ id: number; name?: string; source?: { path?: string }; line?: number }> } | undefined;
    const frame = frames?.stackFrames?.[0];
    if (!frame) return 'no stack frame — the program may not be stopped';

    const scopes = (await session.request('scopes', { frameId: frame.id })) as
      | { scopes?: Array<{ name?: string; variablesReference: number }> }
      | undefined;
    const scope = scopes?.scopes?.[0];
    if (!scope) return 'no variables in this frame';

    const vars = (await session.request('variables', { variablesReference: scope.variablesReference })) as
      | { variables?: Array<{ name: string; value?: string; type?: string }> }
      | undefined;
    const list = vars?.variables ?? [];
    if (!list.length) return `no ${scope.name?.toLowerCase() ?? 'local'} variables`;

    const lines = list
      .slice(0, 40)
      .map((v) => `${v.name} = ${String(v.value ?? '').slice(0, 120)}${v.type ? `  (${v.type})` : ''}`);
    const where = `${basename(frame.source?.path ?? '')}:${frame.line ?? '?'}`;
    return `${scope.name ?? 'Locals'} at ${where}\n${lines.join('\n')}`;
  } catch (err) {
    return `could not read variables: ${(err as Error).message}`;
  }
}

export async function evaluate(expression: string): Promise<string> {
  if (!current) return 'no debug session is running';
  const session = current;
  try {
    const frames = (await session.request('stackTrace', {
      threadId: session.getThread(),
      startFrame: 0,
      levels: 1,
    })) as { stackFrames?: Array<{ id: number }> } | undefined;
    const frameId = frames?.stackFrames?.[0]?.id;
    const reply = (await session.request('evaluate', {
      expression,
      frameId,
      context: 'repl',
    })) as { result?: string; type?: string } | undefined;
    return String(reply?.result ?? '(no result)').slice(0, 2_000);
  } catch (err) {
    return `could not evaluate: ${(err as Error).message}`;
  }
}

export function describeStop(stop: DapStop): string {
  const parts: string[] = [];
  if (stop.state === 'paused' && stop.file) {
    parts.push(`paused at ${basename(stop.file)}:${stop.line ?? '?'} (${stop.reason})`);
  } else {
    parts.push(stop.reason);
  }
  if (stop.output) parts.push(stop.output);
  return parts.filter(Boolean).join('\n');
}

/** The adapters worth probing, one per command, for the doctor panel. */
export function availableAdapters(): Array<{ language: string; command: string; probe: string }> {
  const seen = new Map<string, { language: string; command: string; probe: string }>();
  for (const [language, adapter] of Object.entries(REGISTRY)) {
    const custom = override(language);
    const entry = custom ?? adapter;
    if (seen.has(entry.command)) continue;
    seen.set(entry.command, { language, command: entry.command, probe: entry.probe });
  }
  return [...seen.values()];
}
