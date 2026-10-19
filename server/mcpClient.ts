/**
 * Minimal MCP *client* for ptype.
 *
 * ptype already exposes an MCP server (`/mcp`) that agents call. This is the
 * other side: it lets Pip consume external MCP servers declared in
 *
 *   ~/.config/ptype/mcp.json        (override with PTYPE_MCP_CONFIG)
 *
 *   { "servers": [
 *       { "name": "filesystem", "command": "npx",
 *         "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"] },
 *       { "name": "github", "url": "https://api.githubcopilot.com/mcp/",
 *         "headers": { "Authorization": "Bearer ${GITHUB_TOKEN}" } }
 *   ] }
 *
 * Tools are namespaced `mcp__<server>__<tool>` so they never collide with
 * ptype's own actions. Missing config = no external tools, no error.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';

export interface McpServerConfig {
  name: string;
  enabled?: boolean;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
}

export interface McpTool {
  server: string;
  name: string;
  namespaced: string;
  description?: string;
  inputSchema?: unknown;
}

interface RpcMessage {
  jsonrpc: '2.0';
  id?: number;
  method?: string;
  params?: unknown;
  result?: any;
  error?: { code: number; message: string; data?: unknown };
}

const PROTOCOL = '2024-11-05';
const REQUEST_TIMEOUT_MS = 30_000;

function expand(value: string): string {
  return value.replace(/\$\{([A-Z0-9_]+)\}/gi, (_, key) => process.env[key] ?? '');
}

function parseSse(text: string): RpcMessage[] {
  const out: RpcMessage[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const raw = line.slice(5).trim();
    if (!raw) continue;
    try {
      out.push(JSON.parse(raw) as RpcMessage);
    } catch {
      /* ignore non-JSON keepalives */
    }
  }
  return out;
}

class Connection {
  readonly tools: McpTool[] = [];
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private proc?: ChildProcessWithoutNullStreams;
  private stdout = '';
  private sessionId?: string;
  private ready = false;

  readonly cfg: McpServerConfig;

  constructor(cfg: McpServerConfig) {
    this.cfg = cfg;
  }

  async connect(): Promise<void> {
    if (this.ready) return;
    if (this.cfg.command) this.startStdio();
    else if (!this.cfg.url) throw new Error('needs "command" or "url"');

    await this.request('initialize', {
      protocolVersion: PROTOCOL,
      capabilities: {},
      clientInfo: { name: 'ptype', version: '0.1' },
    });
    this.notify('notifications/initialized', {});
    this.ready = true;

    const listed = (await this.request('tools/list', {})) as { tools?: any[] } | undefined;
    for (const t of listed?.tools ?? []) {
      if (!t?.name) continue;
      this.tools.push({
        server: this.cfg.name,
        name: String(t.name),
        namespaced: `mcp__${this.cfg.name}__${t.name}`,
        description: typeof t.description === 'string' ? t.description : undefined,
        inputSchema: t.inputSchema,
      });
    }
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    const res = (await this.request('tools/call', { name, arguments: args })) as {
      content?: any[];
      isError?: boolean;
    };
    const parts = (res?.content ?? [])
      .map((c) => (c?.type === 'text' ? String(c.text ?? '') : c?.type ? `<${c.type}>` : ''))
      .filter(Boolean);
    const text = parts.join('\n').trim();
    return res?.isError ? `error: ${text || 'tool failed'}` : text || '(no output)';
  }

  close(): void {
    try {
      this.proc?.kill();
    } catch {
      /* ignore */
    }
    this.failAll(new Error('closed'));
  }

  private startStdio(): void {
    const env: Record<string, string | undefined> = { ...process.env };
    for (const [k, v] of Object.entries(this.cfg.env ?? {})) env[k] = expand(v);
    this.proc = spawn(this.cfg.command!, (this.cfg.args ?? []).map(expand), {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk: string) => this.onStdout(chunk));
    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', () => {
      /* MCP servers log to stderr; keep it quiet */
    });
    this.proc.on('error', (err) => this.failAll(err));
    this.proc.on('exit', (code) => this.failAll(new Error(`server exited (${code ?? 'signal'})`)));
  }

  private onStdout(chunk: string): void {
    this.stdout += chunk;
    let nl: number;
    while ((nl = this.stdout.indexOf('\n')) >= 0) {
      const line = this.stdout.slice(0, nl).trim();
      this.stdout = this.stdout.slice(nl + 1);
      if (!line) continue;
      try {
        this.settle(JSON.parse(line) as RpcMessage);
      } catch {
        /* ignore malformed lines */
      }
    }
  }

  private settle(msg: RpcMessage | undefined): void {
    if (!msg || typeof msg.id !== 'number') return;
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) p.reject(new Error(msg.error.message));
    else p.resolve(msg.result);
  }

  private settleError(id: number, err: Error): void {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    clearTimeout(p.timer);
    p.reject(err);
  }

  private failAll(err: Error): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(err);
      this.pending.delete(id);
    }
  }

  private request(method: string, params: unknown): Promise<any> {
    const id = this.nextId++;
    const msg: RpcMessage = { jsonrpc: '2.0', id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      try {
        if (this.cfg.url) {
          void this.postHttp(msg).then((res) => this.settle(res)).catch((err) => this.settleError(id, err as Error));
        } else {
          this.proc?.stdin.write(`${JSON.stringify(msg)}\n`);
        }
      } catch (err) {
        this.settleError(id, err as Error);
      }
    });
  }

  private notify(method: string, params: unknown): void {
    const msg: RpcMessage = { jsonrpc: '2.0', method, params };
    if (this.cfg.url) void this.httpHeaders().then((headers) => fetch(this.cfg.url!, { method: 'POST', headers, body: JSON.stringify(msg) })).catch(() => {});
    else this.proc?.stdin.write(`${JSON.stringify(msg)}\n`);
  }

  private async httpHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    };
    for (const [k, v] of Object.entries(this.cfg.headers ?? {})) headers[k] = expand(v);
    if (this.sessionId) headers['mcp-session-id'] = this.sessionId;
    return headers;
  }

  private async postHttp(msg: RpcMessage): Promise<RpcMessage> {
    const res = await fetch(this.cfg.url!, {
      method: 'POST',
      headers: await this.httpHeaders(),
      body: JSON.stringify(msg),
    });
    const sid = res.headers.get('mcp-session-id');
    if (sid) this.sessionId = sid;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    const text = await res.text();
    const parsed: RpcMessage[] | RpcMessage = type.includes('text/event-stream') ? parseSse(text) : JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const hit = list.find((m) => m?.id === msg.id);
    if (!hit) throw new Error(`no response for ${msg.method}`);
    return hit;
  }
}

function configPath(): string {
  const override = process.env.PTYPE_MCP_CONFIG;
  if (override) return isAbsolute(override) ? override : join(process.cwd(), override);
  return join(homedir(), '.config', 'ptype', 'mcp.json');
}

function readConfig(): McpServerConfig[] {
  let raw: string;
  try {
    raw = readFileSync(configPath(), 'utf8');
  } catch {
    return [];
  }
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn(`mcp: ${configPath()} is not valid JSON`);
    return [];
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.servers) ? parsed.servers : [];
  return list.filter((s: any) => s && typeof s.name === 'string') as McpServerConfig[];
}

function writeConfig(servers: McpServerConfig[]): void {
  const file = configPath();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ servers }, null, 2)}\n`);
}

interface Entry {
  cfg: McpServerConfig;
  conn?: Connection;
  error?: string;
}

let entries: Promise<Entry[]> | null = null;

async function ensure(): Promise<Entry[]> {
  if (!entries) {
    entries = (async () =>
      Promise.all(
        readConfig()
          .filter((cfg) => cfg.enabled !== false)
          .map(async (cfg) => {
            const conn = new Connection(cfg);
            try {
              await conn.connect();
              return { cfg, conn };
            } catch (err) {
              console.warn(`mcp: ${cfg.name}: ${(err as Error).message}`);
              return { cfg, error: (err as Error).message };
            }
          }),
      ))();
  }
  return entries;
}

export async function mcpTools(): Promise<McpTool[]> {
  return (await ensure()).flatMap((e) => e.conn?.tools ?? []);
}

export async function callMcpTool(namespaced: string, args: Record<string, unknown>): Promise<string> {
  for (const e of await ensure()) {
    const tool = e.conn?.tools.find((t) => t.namespaced === namespaced);
    if (tool && e.conn) return e.conn.callTool(tool.name, args);
  }
  throw new Error(`unknown MCP tool: ${namespaced}`);
}

export interface McpServerStatus {
  name: string;
  transport: 'stdio' | 'http';
  enabled: boolean;
  connected: boolean;
  toolCount: number;
  tools: string[];
  error?: string;
}

/** Every configured server (including disabled ones) with live status. */
export async function listServers(): Promise<McpServerStatus[]> {
  const live = await ensure();
  return readConfig().map((cfg) => {
    const entry = live.find((e) => e.cfg.name === cfg.name);
    const tools = entry?.conn?.tools ?? [];
    return {
      name: cfg.name,
      transport: cfg.url ? 'http' : 'stdio',
      enabled: cfg.enabled !== false,
      connected: !!entry?.conn,
      toolCount: tools.length,
      tools: tools.map((t) => t.name),
      error: entry?.error,
    };
  });
}

export async function reload(): Promise<void> {
  if (entries) {
    try {
      (await entries).forEach((e) => e.conn?.close());
    } catch {
      /* ignore */
    }
  }
  entries = null;
}

export async function addServer(cfg: McpServerConfig): Promise<void> {
  const all = readConfig();
  const i = all.findIndex((s) => s.name === cfg.name);
  if (i >= 0) all[i] = { ...all[i], ...cfg };
  else all.push(cfg);
  writeConfig(all);
  await reload();
}

export async function removeServer(name: string): Promise<void> {
  writeConfig(readConfig().filter((s) => s.name !== name));
  await reload();
}

export async function setEnabled(name: string, enabled: boolean): Promise<void> {
  const all = readConfig();
  const server = all.find((s) => s.name === name);
  if (server) server.enabled = enabled;
  writeConfig(all);
  await reload();
}
