import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, delimiter, extname, join, normalize, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Real language-server intelligence for the agent. ptype spawns the language
 * server for a file's language (typescript-language-server, pyright, gopls,
 * clangd, …) over stdio, speaks JSON-RPC with Content-Length framing, and turns
 * answers into short, readable lines the worker can act on: diagnostics,
 * definitions, references and document symbols.
 *
 * Nothing here is bundled — the client is plain Node. Servers are discovered in
 * the project's own node_modules/.bin first, then on PATH and the usual install
 * locations; if none is installed the tools say so and the agent carries on.
 * Point PTYPE_LSP at a JSON map ({"ts":"typescript-language-server --stdio"})
 * to override or add a language.
 */

export interface LspResult {
  ok: boolean;
  output: string;
}

interface ServerSpec {
  command: string;
  args: string[];
  languageId: string;
}

/** The classic server needs a tsserver; TS 7's native `tsc --lsp` needs neither. */
function tsFamily(languageId: string): ServerSpec[] {
  return [
    { command: 'typescript-language-server', args: ['--stdio'], languageId },
    { command: 'tsc', args: ['--lsp', '--stdio'], languageId },
  ];
}

const DEFAULT_SERVERS: Record<string, ServerSpec[]> = {
  ts: tsFamily('typescript'),
  mts: tsFamily('typescript'),
  cts: tsFamily('typescript'),
  tsx: tsFamily('typescriptreact'),
  js: tsFamily('javascript'),
  mjs: tsFamily('javascript'),
  cjs: tsFamily('javascript'),
  jsx: tsFamily('javascriptreact'),
  py: [
    { command: 'pyright-langserver', args: ['--stdio'], languageId: 'python' },
    { command: 'pylsp', args: [], languageId: 'python' },
  ],
  go: [{ command: 'gopls', args: [], languageId: 'go' }],
  rs: [{ command: 'rust-analyzer', args: [], languageId: 'rust' }],
  c: [{ command: 'clangd', args: [], languageId: 'c' }],
  h: [{ command: 'clangd', args: [], languageId: 'c' }],
  cc: [{ command: 'clangd', args: [], languageId: 'cpp' }],
  cpp: [{ command: 'clangd', args: [], languageId: 'cpp' }],
  cxx: [{ command: 'clangd', args: [], languageId: 'cpp' }],
  hpp: [{ command: 'clangd', args: [], languageId: 'cpp' }],
};

let serversCache: Record<string, ServerSpec[]> | null = null;

function loadServers(): Record<string, ServerSpec[]> {
  if (serversCache) return serversCache;
  const map: Record<string, ServerSpec[]> = {};
  for (const [ext, specs] of Object.entries(DEFAULT_SERVERS)) map[ext] = specs;
  const raw = process.env.PTYPE_LSP;
  if (raw) {
    try {
      const obj = JSON.parse(raw) as Record<string, string>;
      for (const [key, value] of Object.entries(obj)) {
        const ext = key.replace(/^\./, '').toLowerCase();
        const [bin, ...args] = String(value).trim().split(/\s+/);
        if (bin) map[ext] = [{ command: bin, args, languageId: ext }];
      }
    } catch {
      /* a malformed override is ignored */
    }
  }
  serversCache = map;
  return map;
}

function isExecutable(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

let searchDirsCache: string[] | null = null;

/**
 * Where to look for a language server. PATH first, then the usual install
 * locations — a GUI-launched app inherits a minimal PATH, so Homebrew, cargo,
 * volta, bun and `~/go/bin` are searched too.
 */
function searchDirs(): string[] {
  if (searchDirsCache) return searchDirsCache;
  const home = homedir();
  const dirs = [
    ...(process.env.PATH ?? '').split(delimiter),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
    join(home, '.cargo/bin'),
    join(home, '.local/bin'),
    join(home, '.volta/bin'),
    join(home, '.bun/bin'),
    join(home, '.deno/bin'),
    join(home, '.local/share/pnpm'),
    join(home, 'go/bin'),
  ].filter(Boolean);
  searchDirsCache = [...new Set(dirs)];
  return searchDirsCache;
}

/** First executable found on PATH or in a known bin directory, or null. */
function which(command: string): string | null {
  if (command.includes('/')) return isExecutable(command) ? command : null;
  for (const dir of searchDirs()) {
    const full = join(dir, command);
    if (isExecutable(full)) return full;
  }
  return null;
}

let tscChecked = new Map<string, boolean>();

/** Only TypeScript 7's `tsc --lsp` is a language server. A project pinning an
 *  older tsc would otherwise spawn, fail, and stall the check. */
function tscIsServer(bin: string): boolean {
  const cached = tscChecked.get(bin);
  if (cached !== undefined) return cached;
  let ok = false;
  try {
    const out = execFileSync(bin, ['--version'], { encoding: 'utf8', timeout: 5000 });
    const major = Number(/(\d+)\.\d+/.exec(out)?.[1] ?? 0);
    ok = major >= 7;
  } catch {
    ok = false;
  }
  tscChecked.set(bin, ok);
  return ok;
}

/**
 * Resolve a server for a specific project: the copy in that project's
 * node_modules/.bin wins, then the machine-wide install. A local `tsc` is only
 * used when it is TypeScript 7, the release that ships a language server.
 */
export function whichFor(command: string, dir?: string): string | null {
  if (command.includes('/')) return isExecutable(command) ? command : null;
  if (dir) {
    const local = join(dir, 'node_modules', '.bin', command);
    if (isExecutable(local) && (command !== 'tsc' || tscIsServer(local))) return local;
  }
  return which(command);
}

let tsserverCache: string | null | undefined;

/** A tsserver.js the TypeScript language server can use, if we can find one. */
function findTsserver(): string | null {
  if (tsserverCache !== undefined) return tsserverCache;
  let found: string | null = null;
  const env = process.env.PTYPE_TSSERVER;
  if (env && existsSync(env)) found = env;
  else {
    try {
      found = createRequire(import.meta.url).resolve('typescript/lib/tsserver.js');
    } catch {
      found = null;
    }
  }
  tsserverCache = found;
  return found;
}

function specsFor(path: string): ServerSpec[] {
  const ext = extname(path).slice(1).toLowerCase();
  return loadServers()[ext] ?? [];
}

function resolveIn(dir: string, rel: string): string {
  const p = normalize(join(dir, rel || '.'));
  const root = normalize(dir);
  if (p !== root && !p.startsWith(root + '/')) throw new Error(`path escapes workspace: ${rel}`);
  return p;
}

interface RpcMessage {
  id?: number | string;
  method?: string;
  result?: unknown;
  error?: { message?: string };
  params?: {
    uri?: string;
    diagnostics?: unknown[];
    items?: unknown[];
  };
}

/** One language server process, spoken to over stdio. */
class LspClient {
  private buf = Buffer.alloc(0);
  private seq = 0;
  private dead = false;
  private capabilities: Record<string, unknown> = {};
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private readonly diags = new Map<string, unknown[]>();
  private readonly waiters = new Map<string, (d: unknown[]) => void>();

  private constructor(
    private readonly rootDir: string,
    private readonly proc: ChildProcessWithoutNullStreams,
  ) {}

  static async create(spec: ServerSpec, rootDir: string): Promise<{ client: LspClient } | { error: string }> {
    let proc: ChildProcessWithoutNullStreams;
    try {
      proc = spawn(spec.command, spec.args, { cwd: rootDir, env: process.env });
    } catch (err) {
      return { error: (err as Error).message };
    }
    const client = new LspClient(rootDir, proc);
    const err = await client.handshake();
    if (err) {
      client.dispose();
      return { error: err };
    }
    return { client };
  }

  private handshake(): Promise<string | null> {
    return new Promise((done) => {
      let settled = false;
      const finish = (err: string | null) => {
        if (!settled) {
          settled = true;
          done(err);
        }
      };
      this.proc.on('error', (err) => {
        this.dead = true;
        this.failAll(err);
        finish(err.message);
      });
      this.proc.stdout.on('data', (d: Buffer) => this.onData(d));
      this.proc.on('exit', () => {
        this.dead = true;
        this.failAll(new Error('language server exited'));
      });
      const rootUri = pathToFileURL(this.rootDir).href;
      const ts = findTsserver();
      this.request('initialize', {
        processId: process.pid,
        rootUri,
        workspaceFolders: [{ uri: rootUri, name: basename(this.rootDir) }],
        capabilities: {
          textDocument: { synchronize: {}, publishDiagnostics: { relatedInformation: true }, definition: {}, references: {}, hover: {}, documentSymbol: {} },
          workspace: { configuration: true, workspaceFolders: true },
        },
        initializationOptions: ts ? { tsserver: { path: ts } } : {},
      })
        .then((res) => {
          this.capabilities = ((res as { capabilities?: Record<string, unknown> })?.capabilities ?? {}) as Record<string, unknown>;
          this.notify('initialized', {});
          finish(null);
        })
        .catch((err: Error) => finish(err.message));
      setTimeout(() => finish('timed out during initialize'), 6000);
    });
  }

  request(method: string, params: unknown): Promise<unknown> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ jsonrpc: '2.0', id, method, params });
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`language server timed out on ${method}`));
      }, 8000);
    });
  }

  private notify(method: string, params: unknown): void {
    this.send({ jsonrpc: '2.0', method, params });
  }

  didOpen(uri: string, languageId: string, text: string): void {
    this.notify('textDocument/didOpen', { textDocument: { uri, languageId, version: 1, text } });
  }

  /** True when the server wants the client to pull diagnostics. */
  supportsPullDiagnostics(): boolean {
    return Boolean((this.capabilities as { diagnosticProvider?: unknown }).diagnosticProvider);
  }

  /** Resolve with the diagnostics the server publishes for a document. */
  waitDiagnostics(uri: string, timeout: number): Promise<unknown[]> {
    if (this.diags.has(uri)) return Promise.resolve(this.diags.get(uri) ?? []);
    return new Promise((resolve) => {
      let settled = false;
      const done = (list: unknown[]) => {
        if (settled) return;
        settled = true;
        this.waiters.delete(uri);
        resolve(list);
      };
      this.waiters.set(uri, done);
      setTimeout(() => done(this.diags.get(uri) ?? []), timeout);
    });
  }

  private send(msg: unknown): void {
    if (this.dead) return;
    const body = JSON.stringify(msg);
    try {
      this.proc.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
    } catch {
      /* pipe closed */
    }
  }

  private onData(chunk: Buffer): void {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      let head = this.buf.indexOf('\r\n\r\n');
      let sep = 4;
      if (head < 0) {
        head = this.buf.indexOf('\n\n');
        sep = 2;
      }
      if (head < 0) break;
      const header = this.buf.subarray(0, head).toString('utf8');
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.buf = this.buf.subarray(head + sep);
        continue;
      }
      const start = head + sep;
      const length = Number(match[1]);
      if (this.buf.length < start + length) break;
      const body = this.buf.subarray(start, start + length).toString('utf8');
      this.buf = this.buf.subarray(start + length);
      try {
        this.handle(JSON.parse(body) as RpcMessage);
      } catch {
        /* skip a malformed frame */
      }
    }
  }

  private handle(msg: RpcMessage): void {
    if (msg.id !== undefined && (msg.result !== undefined || msg.error !== undefined)) {
      const p = this.pending.get(msg.id as number);
      if (p) {
        this.pending.delete(msg.id as number);
        if (msg.error) p.reject(new Error(String(msg.error.message ?? 'language server error')));
        else p.resolve(msg.result);
      }
      return;
    }
    if (msg.method === 'textDocument/publishDiagnostics') {
      const uri = String(msg.params?.uri ?? '');
      const list = msg.params?.diagnostics ?? [];
      this.diags.set(uri, list);
      this.waiters.get(uri)?.(list);
      return;
    }
    if (msg.method && msg.id !== undefined) this.respondToServer(msg);
  }

  private respondToServer(msg: RpcMessage): void {
    let result: unknown = null;
    if (msg.method === 'workspace/configuration') result = (msg.params?.items ?? []).map(() => null);
    else if (msg.method === 'workspace/workspaceFolders') {
      result = [{ uri: pathToFileURL(this.rootDir).href, name: basename(this.rootDir) }];
    }
    this.send({ jsonrpc: '2.0', id: msg.id, result });
  }

  private failAll(err: Error): void {
    for (const [, p] of this.pending) p.reject(err);
    this.pending.clear();
  }

  dispose(): void {
    this.dead = true;
    try {
      this.proc.kill();
    } catch {
      /* already gone */
    }
  }
}

type Connect = { client: LspClient } | { error: string };

const clients = new Map<string, Promise<Connect>>();

function connect(dir: string, spec: ServerSpec): Promise<Connect> {
  const key = `${spec.command}\u0000${dir}`;
  let pending = clients.get(key);
  if (!pending) {
    pending = (async () => {
      mkdirSync(dir, { recursive: true });
      return LspClient.create(spec, dir);
    })();
    clients.set(key, pending);
  }
  return pending;
}

/** Open a file in a server, returning the connection and file url. */
async function opened(dir: string, path: string): Promise<{ client: LspClient; uri: string; languageId: string } | LspResult> {
  const specs = specsFor(path);
  if (specs.length === 0) return { ok: false, output: `no language server configured for ${extname(path) || 'that file type'}` };
  const installed = specs
    .map((spec) => {
      const resolved = whichFor(spec.command, dir);
      return resolved ? { ...spec, command: resolved } : null;
    })
    .filter((spec): spec is ServerSpec => spec !== null);
  if (installed.length === 0) {
    return { ok: false, output: `language server not installed for ${extname(path)} (tried ${specs.map((s) => s.command).join(', ')}; set PTYPE_LSP)` };
  }
  let abs: string;
  try {
    abs = resolveIn(dir, path);
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
  if (!existsSync(abs)) return { ok: false, output: `no such file: ${path}` };
  const text = readFileSync(abs, 'utf8');
  const uri = pathToFileURL(abs).href;
  let lastError = '';
  for (const spec of installed) {
    const conn = await connect(dir, spec);
    if ('error' in conn) {
      lastError = `${spec.command}: ${conn.error}`;
      continue;
    }
    conn.client.didOpen(uri, spec.languageId, text);
    return { client: conn.client, uri, languageId: spec.languageId };
  }
  return { ok: false, output: lastError || 'no language server could start' };
}

interface Diagnostic {
  severity?: number;
  message?: string;
  source?: string;
  code?: string | number;
  range?: { start?: { line?: number; character?: number } };
}

const SEVERITY = ['error', 'warning', 'info', 'hint'];

function formatDiagnostics(list: unknown[]): string {
  const diags = list as Diagnostic[];
  if (!diags.length) return 'no diagnostics (clean)';
  return diags
    .map((d) => {
      const sev = SEVERITY[(d.severity ?? 1) - 1] ?? 'error';
      const line = (d.range?.start?.line ?? 0) + 1;
      const col = (d.range?.start?.character ?? 0) + 1;
      const src = d.source ? ` (${d.source})` : '';
      return `${line}:${col} [${sev}] ${(d.message ?? '').replace(/\s+/g, ' ').slice(0, 200)}${src}`;
    })
    .slice(0, 40)
    .join('\n');
}

interface Locationish {
  uri?: string;
  targetUri?: string;
  range?: { start?: { line?: number; character?: number } };
  targetRange?: { start?: { line?: number; character?: number } };
}

function formatLocations(dir: string, result: unknown): string {
  const arr = Array.isArray(result) ? result : result ? [result] : [];
  const out: string[] = [];
  for (const item of arr as Locationish[]) {
    const uri = item.targetUri ?? item.uri;
    if (!uri) continue;
    const range = item.targetRange ?? item.range;
    const line = (range?.start?.line ?? 0) + 1;
    const col = (range?.start?.character ?? 0) + 1;
    let file = uri;
    try {
      file = relative(dir, fileURLToPath(uri)) || '.';
    } catch {
      /* keep the raw uri */
    }
    out.push(`${file}:${line}:${col}`);
  }
  return out.slice(0, 40).join('\n') || 'no result';
}

function formatHover(result: unknown): string {
  const contents = (result as { contents?: unknown } | null)?.contents;
  if (typeof contents === 'string') return contents.slice(0, 800);
  const parts = Array.isArray(contents) ? contents : contents ? [contents] : [];
  const text = parts
    .map((c) => (typeof c === 'string' ? c : String((c as { value?: string }).value ?? '')))
    .join('\n')
    .trim();
  return text.slice(0, 800) || 'no hover info';
}

interface DocSymbol {
  name?: string;
  kind?: number;
  range?: { start?: { line?: number } };
  location?: { range?: { start?: { line?: number } } };
  children?: DocSymbol[];
}

const SYMBOL_KINDS = ['file', 'module', 'namespace', 'package', 'class', 'method', 'property', 'field', 'constructor', 'enum', 'interface', 'function', 'variable', 'constant', 'string', 'number', 'boolean', 'array', 'object', 'key', 'null', 'enum member', 'struct', 'event', 'operator', 'type parameter'];

function formatSymbols(result: unknown): string {
  const out: string[] = [];
  const walk = (syms: DocSymbol[], depth: number) => {
    for (const s of syms) {
      const line = (s.location?.range?.start?.line ?? s.range?.start?.line ?? 0) + 1;
      const kind = SYMBOL_KINDS[(s.kind ?? 1) - 1] ?? 'symbol';
      out.push(`${'  '.repeat(depth)}${s.name ?? '?'} (${kind}):${line}`);
      if (s.children) walk(s.children, depth + 1);
    }
  };
  walk(Array.isArray(result) ? (result as DocSymbol[]) : [], 0);
  return out.slice(0, 60).join('\n') || 'no symbols';
}

function pulledItems(result: unknown): unknown[] {
  const r = result as { items?: unknown[] } | null;
  return Array.isArray(r?.items) ? r.items : [];
}

/** Real compiler errors and warnings for one file. */
export async function diagnostics(dir: string, path: string): Promise<LspResult> {
  const conn = await opened(dir, path);
  if ('ok' in conn) return conn;
  // Pull model (LSP 3.17): ask the server, it answers with the current set.
  if (conn.client.supportsPullDiagnostics()) {
    try {
      const res = await conn.client.request('textDocument/diagnostic', { textDocument: { uri: conn.uri } });
      return { ok: true, output: formatDiagnostics(pulledItems(res)) };
    } catch {
      /* fall back to the push model below */
    }
  }
  try {
    const list = await conn.client.waitDiagnostics(conn.uri, 2500);
    return { ok: true, output: formatDiagnostics(list) };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

async function locate(
  dir: string,
  path: string,
  line: number,
  col: number,
  method: string,
  extra?: Record<string, unknown>,
): Promise<LspResult> {
  const conn = await opened(dir, path);
  if ('ok' in conn) return conn;
  try {
    const res = await conn.client.request(method, {
      textDocument: { uri: conn.uri },
      position: { line: Math.max(0, (line || 1) - 1), character: Math.max(0, (col || 1) - 1) },
      ...extra,
    });
    if (method === 'textDocument/hover') return { ok: true, output: formatHover(res) };
    if (method === 'textDocument/documentSymbol') return { ok: true, output: formatSymbols(res) };
    return { ok: true, output: formatLocations(dir, res) };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

export function definition(dir: string, path: string, line = 1, col = 1): Promise<LspResult> {
  return locate(dir, path, line, col, 'textDocument/definition');
}

export function references(dir: string, path: string, line = 1, col = 1): Promise<LspResult> {
  return locate(dir, path, line, col, 'textDocument/references', { context: { includeDeclaration: true } });
}

export function hover(dir: string, path: string, line = 1, col = 1): Promise<LspResult> {
  return locate(dir, path, line, col, 'textDocument/hover');
}

export function symbols(dir: string, path: string): Promise<LspResult> {
  return locate(dir, path, 1, 1, 'textDocument/documentSymbol');
}

/** A short, human outcome for a diagnostics report: "clean", "2 errors". */
export function outcome(output: string): { errors: number; warnings: number; label: string } {
  const errors = (output.match(/\[error\]/g) ?? []).length;
  const warnings = (output.match(/\[warning\]/g) ?? []).length;
  const bits: string[] = [];
  if (errors) bits.push(`${errors} error${errors === 1 ? '' : 's'}`);
  if (warnings) bits.push(`${warnings} warning${warnings === 1 ? '' : 's'}`);
  return { errors, warnings, label: bits.join(', ') || 'clean' };
}

/** How a check on one file reads in the work log: "2 errors in app.ts". */
export function checkTarget(path: string, output: string): string {
  const { errors, warnings, label } = outcome(output);
  return errors || warnings ? `${label} in ${path}` : `${path} — clean`;
}

export interface DiagSummary {
  ran: boolean;
  files: number;
  errors: number;
  warnings: number;
  report: string;
}

/** Diagnostics across a set of files, for the tester to gate on. */
export async function workspaceDiagnostics(dir: string, files: string[]): Promise<DiagSummary> {
  let ran = false;
  let checked = 0;
  let errors = 0;
  let warnings = 0;
  const reports: string[] = [];
  for (const file of files.slice(0, 12)) {
    if (!specsFor(file).some((s) => whichFor(s.command, dir))) continue;
    const r = await diagnostics(dir, file);
    if (!r.ok) continue;
    ran = true;
    checked++;
    for (const line of r.output.split('\n')) {
      if (line.includes('[error]')) errors++;
      else if (line.includes('[warning]')) warnings++;
    }
    if (!r.output.startsWith('no diagnostics')) reports.push(`${file}:\n${r.output}`);
  }
  return { ran, files: checked, errors, warnings, report: reports.join('\n').slice(0, 1500) };
}

/** Which language servers are configured and actually installed. */
export function availableServers(): Array<{ extensions: string[]; command: string; installed: boolean }> {
  const grouped = new Map<string, { extensions: string[]; command: string; installed: boolean }>();
  for (const [ext, list] of Object.entries(loadServers())) {
    for (const spec of list) {
      const entry = grouped.get(spec.command) ?? { extensions: [], command: spec.command, installed: Boolean(which(spec.command)) };
      if (!entry.extensions.includes(ext)) entry.extensions.push(ext);
      grouped.set(spec.command, entry);
    }
  }
  return [...grouped.values()].sort((a, b) => Number(b.installed) - Number(a.installed) || a.command.localeCompare(b.command));
}

/** Stop every language server this process started. */
export async function shutdownAll(): Promise<void> {
  const all = [...clients.values()];
  clients.clear();
  for (const p of all) {
    const r = await p.catch(() => null);
    if (r && 'client' in r) r.client.dispose();
  }
}
