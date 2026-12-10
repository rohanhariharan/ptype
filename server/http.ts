import type { IncomingMessage, ServerResponse } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, normalize as normalizePath, resolve } from 'node:path';
import type { Store } from './store';
import type { SeedInput } from './store';
import { chat, chatStream, type ChatTurn, llmHealth, getProvider, setProvider, listModels, probeModels, recommendedModels, contextLength, generateTitle, isConfigured, type ChatRequest } from './llm';
import { patchSettings, readSettings, seedSettings, settingsPath, settingsState } from './settings';
import * as todos from './todos';
import { readChatTodos } from './chatTodos';
import { BRANDS, MODELS, systemRamGb } from './catalog';
import { list as listSubagents } from './subagents';
import { listJobs } from './background';
import { runShellAsync } from './shell';
import { availableAdapters, sessionInfo } from './dap';
import { resolveDbPath } from './index';
import { toolStream } from './actions';
import { fetchUrl } from './webfetch';
import { normalizeElements } from './elements';
import { answerQuestion } from './questions';
import { answerPermission, clear as clearPermissions, rules as permissionRules, type Decision } from './permissions';
import { rootDir, projectDir, tree, reveal, openFile, pathInfo, revealPath, openPath, gitLog, gitBranch } from './workspace';
import { handleMcp, endSession } from './mcp';
import { addServer as addMcpServer, listServers as listMcpServers, removeServer as removeMcpServer, setEnabled as setMcpEnabled, reload as reloadMcp } from './mcpClient';
import * as rag from './rag';
import * as memory from './memory';
import * as files from './files';
import { listAgents as listMeshAgents, listRunning as listMeshRunning, launch as launchMeshAgent, stopAll as stopMeshAgents } from './mesh';
import { buildTable, cursorOf } from './table';
import * as lsp from './lsp';
import { openRepo, repoInfo, commandsFor } from './repo';
import * as serve from './serve';
import * as skills from './skills';
import { checksRoot } from './browser';
import { applyRewind } from './rewind';
import { setupRepository } from './repoSetup';
import { deleteChatLog, renameChatLog, saveChatTurn } from './chats';
import { transcribe } from './stt';
import { CATALOG, catalogEntry } from './plugins';
import * as auth from './auth';
import * as porch from './porch';
import * as billing from './billing';
import * as jobs from './jobs';
import * as runs from './runs';
import * as control from './control';
import * as integrations from './integrations';
import * as connectors from './connectors';
import { bus } from './bus';

function memoryProjectBase(store: Store, id: string): string | undefined {
  const p = store.resolveProject(id);
  return p ? projectDir(p) : undefined;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, mcp-session-id',
  'access-control-expose-headers': 'mcp-session-id',
};

/** Just enough HTML entity decoding for a title or a description. */
function entities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
}

/** A meta tag's content, whichever order its attributes come in. */
function metaContent(html: string, names: string[]): string {
  for (const name of names) {
    const tag = new RegExp(`<meta[^>]*(?:property|name)=["']${name}["'][^>]*>`, 'i').exec(html)?.[0] ?? '';
    const content = /content=["']([\s\S]*?)["']/i.exec(tag)?.[1];
    if (content?.trim()) return entities(content);
  }
  return '';
}

function pageTitle(html: string): string {
  const social = metaContent(html, ['og:title', 'twitter:title']);
  if (social) return social.slice(0, 300);
  const plain = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  return plain ? entities(plain).slice(0, 300) : '';
}

function pageDescription(html: string): string {
  return metaContent(html, ['og:description', 'twitter:description', 'description']).slice(0, 500);
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.wasm': 'application/wasm',
};

function mimeOf(path: string): string {
  return MIME[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * The device API:
 *   GET  /api/health
 *   GET  /api/device/:key
 *   GET  /api/device/:key/projects
 *   GET  /api/device/:key/seeds
 *   POST /api/device/:key/query   { kind, content, project_id?, tags? }
 */
/** Hand a file to whatever the desktop uses to edit text. */
function openInEditor(path: string): void {
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [path]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', path]]
        : ['xdg-open', [path]];
  try {
    spawn(command, args, { detached: true, stdio: 'ignore' }).unref();
  } catch {
    /* no desktop handler — the path still goes back to the caller */
  }
}

export function createHandler(store: Store) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      res.end();
      return;
    }

    const send = (status: number, body: unknown) => {
      // A turn that was cancelled, or a tab that closed mid-request, still
      // reaches the error path after the socket is gone. Writing headers then
      // throws ERR_HTTP_HEADERS_SENT as an unhandled rejection, which buried
      // the real failure and filled engine.log with megabytes of noise.
      if (res.headersSent || res.writableEnded || res.destroyed) return;
      res.writeHead(status, { ...CORS, 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    const url = new URL(req.url ?? '/', 'http://localhost');
    const seg = url.pathname.split('/').filter(Boolean);

    // The agent's browser surface loads a project's real files from here, so
    // UI-check reports live outside the repo so `git add -A` never commits them.
    if (seg[0] === 'checks' && seg[1]) {
      if (!/^[\w.-]+$/.test(seg[1])) return send(404, { error: 'not found' });
      const root = normalizePath(join(checksRoot(), seg[1]));
      const rel = seg.slice(2).map((s) => decodeURIComponent(s)).join('/') || 'report.html';
      const abs = normalizePath(join(root, rel));
      if (abs !== root && !abs.startsWith(root + '/')) {
        return send(403, { error: 'path escapes the checks directory' });
      }
      try {
        if (!statSync(abs).isFile()) return send(404, { error: 'not found' });
        res.writeHead(200, { ...CORS, 'content-type': mimeOf(abs), 'cache-control': 'no-store' });
        res.end(readFileSync(abs));
      } catch {
        return send(404, { error: 'not found' });
      }
    }

    // a generated page can be previewed at localhost without another server.
    if (seg[0] === 'preview' && seg[1]) {
      const project = store.project(decodeURIComponent(seg[1]));
      if (!project) return send(404, { error: 'project not found' });
      const root = normalizePath(projectDir(project));
      const rel = seg.slice(2).map((s) => decodeURIComponent(s)).join('/') || 'index.html';
      const abs = normalizePath(join(root, rel));
      if (abs !== root && !abs.startsWith(root + '/')) {
        return send(403, { error: 'path escapes the workspace' });
      }
      try {
        if (!statSync(abs).isFile()) return send(404, { error: 'not found' });
        res.writeHead(200, { ...CORS, 'content-type': mimeOf(abs), 'cache-control': 'no-store' });
        res.end(readFileSync(abs));
      } catch {
        return send(404, { error: 'not found' });
      }
    }

    // A client (or the worker) asks the app to show a surface.
    if (seg[0] === 'api' && seg[1] === 'surface' && req.method === 'POST') {
      const body = (await readJson(req)) as {
        kind?: string;
        url?: string;
        label?: string;
        path?: string;
        elements?: unknown;
        todo_id?: string;
        project_id?: string;
      };
      if (body?.kind === 'elements') {
        const elements = normalizeElements(body.elements);
        if (!elements.length) return send(400, { error: 'elements required' });
        store.setSurface({
          id: `surface-${Date.now().toString(36)}`,
          kind: 'elements',
          label: (body.label ?? '').trim() || 'View',
          elements,
          todo_id: body.todo_id,
          project_id: body.project_id,
          ts: Date.now(),
        });
        return send(200, { surface: store.surface() });
      }
      const kind: 'terminal' | 'browser' | 'markdown' | 'code' =
        body?.kind === 'browser'
          ? 'browser'
          : body?.kind === 'markdown'
            ? 'markdown'
            : body?.kind === 'code'
              ? 'code'
              : 'terminal';
      store.setSurface({
        id: `surface-${Date.now().toString(36)}`,
        kind,
        label:
          (body?.label ?? '').trim() ||
          (kind === 'browser' ? 'Preview' : kind === 'markdown' ? 'Markdown' : kind === 'code' ? 'Code' : 'Terminal'),
        url: (body?.url ?? '').trim() || undefined,
        path: (body?.path ?? '').trim() || undefined,
        todo_id: body?.todo_id,
        project_id: body?.project_id,
        ts: Date.now(),
      });
      return send(200, { surface: store.surface() });
    }

    // A one-shot editor pass for the surface wand: text in, revised text out.
    if (seg[0] === 'api' && seg[1] === 'refine' && req.method === 'POST') {
      const body = (await readJson(req)) as { text?: string; instruction?: string; kind?: string };
      const text = String(body?.text ?? '').trim();
      const instruction = String(body?.instruction ?? '').trim();
      if (!text && !instruction) return send(400, { error: 'text or instruction required' });

      const kind = body?.kind === 'code' ? 'code' : 'markdown';
      const system =
        kind === 'code'
          ? 'You are a precise code editor. You receive a fragment extracted from a larger file. Revise the fragment in place. Preserve behavior, language and formatting. Return only the revised fragment: no surrounding code, imports, class definitions, fences or explanation.'
          : 'You are a precise prose editor. You receive a passage from a larger document. Revise the passage in place. Preserve its meaning and tone. Return only the revised passage, as plain text with no markdown syntax, quotes or explanation.';
      const prompt = instruction
        ? text
          ? `Instruction: ${instruction}\n\nRevise this ${kind} accordingly:\n\n${text}`
          : `Instruction: ${instruction}\n\nReturn only the ${kind === 'code' ? 'code' : 'text'} to insert.`
        : `Refine this ${kind} in place:\n\n${text}`;

      try {
        const out = (await chat({ prompt, system, numPredict: 2000, uncapped: true })).trim();
        const cleaned =
          kind === 'code'
            ? out.replace(/^```[\w-]*\n?/, '').replace(/\n?```$/, '').trim()
            : out;
        return send(200, { text: cleaned });
      } catch (err) {
        return send(502, { error: (err as Error).message });
      }
    }

    // ptype as an MCP server for agents.
    if (seg[0] === 'mcp' || (seg[0] === 'api' && seg[1] === 'mcp')) {
      const sid = (req.headers['mcp-session-id'] as string | undefined) || undefined;
      if (req.method === 'DELETE') {
        if (sid) endSession(sid);
        return send(200, { ok: true });
      }
      if (req.method !== 'POST') {
        return send(200, { name: 'ptype', transport: 'json-rpc-2.0 over http', tool: 'POST /mcp' });
      }
      const body = await readJson(req);
      const { resp, sessionId } = await handleMcp(store, body as never, sid);
      const extra = sessionId ? { 'mcp-session-id': sessionId } : {};
      if (resp === null) {
        res.writeHead(202, { ...CORS, ...extra });
        res.end();
        return;
      }
      res.writeHead(200, { ...CORS, 'content-type': 'application/json', ...extra });
      res.end(JSON.stringify(resp));
      return;
    }

    // ptype as an MCP *client* — the external servers Pip can call.
    if (seg[0] === 'api' && seg[1] === 'mcps') {
      if (req.method === 'POST' && seg[2] === 'reload') {
        await reloadMcp();
        return send(200, { servers: await listMcpServers() });
      }
      if (req.method === 'GET' && seg.length === 2) {
        return send(200, { servers: await listMcpServers() });
      }
      if (req.method === 'POST' && seg.length === 2) {
        const body = (await readJson(req)) as {
          name?: string;
          command?: string;
          args?: unknown;
          env?: Record<string, string>;
          url?: string;
          headers?: Record<string, string>;
          enabled?: boolean;
        };
        const name = String(body?.name ?? '').trim();
        if (!/^[a-z0-9_-]{1,40}$/i.test(name)) return send(400, { error: 'name must be letters, digits, - or _' });
        const command = typeof body?.command === 'string' ? body.command.trim() : '';
        const url = typeof body?.url === 'string' ? body.url.trim() : '';
        if (!command && !url) return send(400, { error: 'command or url required' });
        await addMcpServer({
          name,
          enabled: body?.enabled !== false,
          command: command || undefined,
          args: Array.isArray(body?.args) ? body.args.map(String) : undefined,
          env: body?.env && typeof body.env === 'object' ? body.env : undefined,
          url: url || undefined,
          headers: body?.headers && typeof body.headers === 'object' ? body.headers : undefined,
        });
        return send(201, { servers: await listMcpServers() });
      }
      const name = seg[2] ? decodeURIComponent(seg[2]) : '';
      if (name && req.method === 'DELETE') {
        await removeMcpServer(name);
        return send(200, { servers: await listMcpServers() });
      }
      if (name && req.method === 'PATCH') {
        const body = (await readJson(req)) as { enabled?: boolean };
        await setMcpEnabled(name, body?.enabled !== false);
        return send(200, { servers: await listMcpServers() });
      }
      return send(405, { error: 'method not allowed' });
    }

    // Local RAG: index the workspaces, retrieve, and draw the backlink graph.
    if (seg[0] === 'api' && seg[1] === 'rag') {
      if (req.method === 'GET' && seg[2] === 'status') {
        return send(200, rag.status(store));
      }
      if (req.method === 'GET' && seg[2] === 'graph') {
        return send(200, rag.graph(store));
      }
      if (req.method === 'POST' && seg[2] === 'index') {
        const wasRunning = rag.indexProgress().running;
        const progress = rag.startIndex(store);
        if (!wasRunning) store.addEvent({ kind: 'rag', title: 'indexing project workspaces' });
        return send(202, { started: !wasRunning, progress, status: rag.status(store) });
      }
      if (req.method === 'POST' && seg[2] === 'query') {
        const body = (await readJson(req)) as { text?: string; k?: number; project?: string };
        const text = (body?.text ?? '').trim();
        if (!text) return send(400, { error: 'text required' });
        return send(200, { results: await rag.query(store, text, body?.k ?? 6, body?.project) });
      }
      if (req.method === 'POST' && seg[2] === 'ask') {
        const body = (await readJson(req)) as { question?: string; project?: string; k?: number };
        const question = (body?.question ?? '').trim();
        if (!question) return send(400, { error: 'question required' });
        const results = await rag.query(store, question, Math.min(12, body?.k ?? 6), body?.project);
        res.writeHead(200, {
          ...CORS,
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        const ac = new AbortController();
        const onClose = () => {
          if (!res.writableEnded) ac.abort();
        };
        res.on('close', onClose);
        const hb = setInterval(() => {
          try {
            res.write(': keep-alive\n\n');
          } catch {
            /* client gone */
          }
        }, 8000);
        const write = (ev: unknown) => {
          try {
            res.write(`data: ${JSON.stringify(ev)}\n\n`);
          } catch {
            ac.abort();
          }
        };
        try {
          write({ sources: results });
          if (!results.length) {
            write({ error: 'No passages matched this question. Try reindexing or a different phrase.' });
          } else {
            const context = results
              .map((r, i) => `[${i + 1}] ${r.project} · ${r.rel}:${r.start}-${r.end}\n${r.text}`)
              .join('\n\n');
            const system = `You answer questions about the person's project files. Use ONLY the passages below. Cite every claim with [n] matching the passage number. If the passages do not answer the question, say so plainly. Be concise.\n\nPassages:\n${context}`;
            for await (const token of chatStream({ prompt: question, system, signal: ac.signal })) {
              if (ac.signal.aborted) break;
              write({ token });
            }
          }
        } catch (err) {
          if (!ac.signal.aborted) write({ error: (err as Error).message });
        } finally {
          clearInterval(hb);
          res.off('close', onClose);
        }
        if (!res.destroyed) {
          try {
            res.write('data: [DONE]\n\n');
            res.end();
          } catch {
            /* client gone */
          }
        }
        return;
      }
      return send(405, { error: 'method not allowed' });
    }

    // Revert one file to the state a run found it in — the diff's Revert.
    if (seg[0] === 'api' && seg[1] === 'fs' && seg[2] === 'restore' && req.method === 'POST') {
      const body = (await readJson(req)) as {
        path?: string;
        text?: string;
        exists?: boolean;
        project_id?: string;
      };
      if (!body?.path?.trim()) return send(400, { error: 'path required' });
      const base = body.project_id ? memoryProjectBase(store, body.project_id) : undefined;
      const r = files.restoreFile(body.path, body.text ?? '', body.exists !== false, base);
      return send(r.ok ? 200 : 400, { ...r, error: r.ok ? undefined : r.output });
    }

    // Filesystem browser for the chat path picker.
    if (seg[0] === 'api' && seg[1] === 'fs') {
      if (seg[2] === 'file') {
        const base =
          req.method === 'GET'
            ? url.searchParams.get('project_id')
              ? memoryProjectBase(store, url.searchParams.get('project_id')!)
              : undefined
            : undefined;
        if (req.method === 'GET') {
          const path = url.searchParams.get('path') ?? '';
          if (!path.trim()) return send(200, { ok: false, text: '', output: 'path required' });
          return send(200, files.readText(path, base));
        }
        if (req.method === 'PUT') {
          const body = (await readJson(req)) as { path?: string; text?: string; project_id?: string };
          if (!body?.path?.trim()) return send(400, { ok: false, text: '', output: 'path required', error: 'path required' });
          const projectBase = body.project_id ? memoryProjectBase(store, body.project_id) : undefined;
          const r = files.writeFile(body.path, body.text ?? '', projectBase);
          return send(r.ok ? 200 : 400, { ...r, error: r.ok ? undefined : r.output });
        }        return send(405, { error: 'method not allowed' });
      }
      if (req.method === 'GET' && seg.length === 2) {
        const path = url.searchParams.get('path') ?? '~';
        const base = url.searchParams.get('project_id')
          ? memoryProjectBase(store, url.searchParams.get('project_id')!)
          : undefined;
        return send(200, files.browse(path, base));
      }
      return send(405, { error: 'method not allowed' });
    }

    // Memory: the store agents read/write, plus the per-agent access levels.
    if (seg[0] === 'api' && seg[1] === 'memory') {
      if (seg[2] === 'levels') {
        if (req.method === 'GET') return send(200, { levels: memory.levels(store) });
        if (req.method === 'PUT') {
          const body = (await readJson(req)) as { agent?: string; level?: string };
          const agent = String(body?.agent ?? '').trim();
          if (!agent) return send(400, { error: 'agent required' });
          try {
            const level = memory.setLevel(store, agent, String(body?.level ?? ''));
            return send(200, { levels: memory.levels(store), agent, level });
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        return send(405, { error: 'method not allowed' });
      }
      if (req.method === 'GET' && seg.length === 2) {
        const query = url.searchParams.get('query') ?? '';
        const scope = url.searchParams.get('scope') ?? '';
        const projectId = url.searchParams.get('project_id') ?? '';
        return send(200, { memories: memory.list(store, { query, scope, project_id: projectId }) });
      }
      if (req.method === 'POST' && seg.length === 2) {
        const body = (await readJson(req)) as {
          text?: string;
          scope?: string;
          project_id?: string;
          kind?: string;
          file?: string;
          conversation_id?: string;
          conversation_title?: string;
        };
        try {
          const m = memory.create(store, 'user', body);
          return send(201, { memory: m });
        } catch (err) {
          return send(400, { error: (err as Error).message });
        }
      }
      const id = seg[2] ? decodeURIComponent(seg[2]) : '';
      if (id && req.method === 'GET') {
        const m = memory.get(store, id);
        return m ? send(200, { memory: m }) : send(404, { error: 'not found' });
      }
      if (id && req.method === 'PATCH') {
        const body = (await readJson(req)) as { text?: string; kind?: string; pinned?: boolean };
        try {
          const m = memory.update(store, id, body);
          return m ? send(200, { memory: m }) : send(404, { error: 'not found' });
        } catch (err) {
          return send(400, { error: (err as Error).message });
        }
      }
      if (id && req.method === 'DELETE') {
        return send(200, { ok: memory.forget(store, id) });
      }
      return send(405, { error: 'method not allowed' });
    }

    // Tachyon launcher — start a real agent process that joins the mesh.
    if (seg[0] === 'api' && seg[1] === 'mesh') {
      if (req.method === 'GET' && seg.length === 2) {
        return send(200, { agents: listMeshAgents(), running: listMeshRunning() });
      }
      if (req.method === 'POST' && seg[2] === 'launch') {
        if (control.isPaused()) return send(423, { error: 'proto Engine is paused — resume control to start new work' });
        const body = (await readJson(req)) as { project_id?: string; agent?: string };
        try {
          return send(200, { run: launchMeshAgent(store, String(body?.project_id ?? ''), String(body?.agent ?? '')) });
        } catch (e) {
          return send(400, { error: (e as Error).message });
        }
      }
      if (req.method === 'POST' && seg[2] === 'stop') {
        const stopped = stopMeshAgents();
        store.addEvent({ kind: 'mesh', title: `stopped ${stopped} agent${stopped === 1 ? '' : 's'}` });
        return send(200, { ok: true, stopped });
      }
    }

    // Tachyon Table — our NetworkTables-like live key/value view over the ledger.
    if (seg[0] === 'api' && seg[1] === 'table') {
      const topics = buildTable(store);
      if (seg.length === 2) {
        const prefix = url.searchParams.get('prefix');
        const list = prefix ? topics.filter((t) => t.topic.startsWith(prefix)) : topics;
        return send(200, { cursor: cursorOf(store), topics: list });
      }
      const topic = '/' + seg.slice(2).join('/');
      const hit = topics.find((t) => t.topic === topic);
      if (!hit) return send(404, { error: 'no such topic', topic });
      return send(200, hit);
    }

    try {
      if (seg[0] === 'api' && seg[1] === 'health' && req.method === 'GET') {
        return send(200, { ok: true });
      }

      // Live change stream: the engine pings whenever the ledger changes, so
      // surfaces can refresh on push instead of polling.
      if (seg[0] === 'api' && seg[1] === 'events' && req.method === 'GET') {
        res.writeHead(200, {
          ...CORS,
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
        });
        res.write('retry: 3000\n\n');
        const onChange = () => {
          try {
            res.write(`data: {"t":${Date.now()}}\n\n`);
          } catch {
            /* client gone */
          }
        };
        bus.on('change', onChange);
        const hb = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            /* client gone */
          }
        }, 15000);
        req.on('close', () => {
          bus.off('change', onChange);
          clearInterval(hb);
          res.end();
        });
        return;
      }

      // Control plane: what is running, and the one switch that stops it all.
      if (seg[0] === 'api' && seg[1] === 'control') {
        if (req.method === 'GET' && seg.length === 2) {
          const liveRuns = runs.active();
          const liveJobs = store.jobs().filter((j) => j.status === 'running' || j.status === 'queued');
          return send(200, {
            paused: control.isPaused(),
            pausedAt: control.pausedAt() || undefined,
            runs: liveRuns,
            activeRuns: liveRuns.length,
            activeJobs: liveJobs.length,
            activeAgents: listMeshRunning().length,
          });
        }
        if (req.method === 'POST' && seg[2] === 'pause') {
          control.setPaused(true);
          const stoppedRuns = runs.stopAll();
          const stoppedJobs = jobs.stopAll(store);
          const stoppedAgents = stopMeshAgents();
          store.addEvent({
            kind: 'system',
            title: 'paused all work',
            detail: `${stoppedRuns} run${stoppedRuns === 1 ? '' : 's'} · ${stoppedJobs} job${stoppedJobs === 1 ? '' : 's'} · ${stoppedAgents} agent${stoppedAgents === 1 ? '' : 's'} stopped`,
          });
          return send(200, { paused: true, stoppedRuns, stoppedJobs, stoppedAgents });
        }
        if (req.method === 'POST' && seg[2] === 'resume') {
          control.setPaused(false);
          store.addEvent({ kind: 'system', title: 'resumed control' });
          return send(200, { paused: false });
        }
        if (req.method === 'POST' && seg[2] === 'stop-all') {
          const stoppedRuns = runs.stopAll();
          const stoppedJobs = jobs.stopAll(store);
          const stoppedAgents = stopMeshAgents();
          store.addEvent({
            kind: 'system',
            title: 'stopped all work',
            detail: `${stoppedRuns} run${stoppedRuns === 1 ? '' : 's'} · ${stoppedJobs} job${stoppedJobs === 1 ? '' : 's'} · ${stoppedAgents} agent${stoppedAgents === 1 ? '' : 's'} stopped`,
          });
          return send(200, { ok: true, stoppedRuns, stoppedJobs, stoppedAgents });
        }
        return send(405, { error: 'method not allowed' });
      }

      // Remembered permission answers: what "always allow" saved, and the one
      // place to take it back.
      if (seg[0] === 'api' && seg[1] === 'permissions') {
        if (req.method === 'GET') return send(200, { rules: permissionRules(store) });
        if (req.method === 'DELETE') {
          clearPermissions(store);
          store.addEvent({ kind: 'system', title: 'cleared saved permissions' });
          return send(200, { rules: [] });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'runs') {
        if (req.method === 'GET' && seg.length === 2) {
          return send(200, { runs: runs.list(), paused: control.isPaused() });
        }
        if (req.method === 'POST' && seg.length === 2) {
          const body = (await readJson(req)) as { todoId?: string; model?: string; persona?: string };
          if (!body?.todoId) return send(400, { error: 'todoId required' });
          try {
            const started = runs.startRun(store, body.todoId, { model: body.model, persona: body.persona });
            return send(202, { run: started.run });
          } catch (e) {
            return send(423, { error: (e as Error).message });
          }
        }
        if (seg[2] === 'stop-all' && req.method === 'POST') {
          return send(200, { ok: true, stopped: runs.stopAll() });
        }
        const runId = seg[2] ? decodeURIComponent(seg[2]) : '';
        if (runId && seg[3] === 'stop' && req.method === 'POST') {
          const run = runs.stop(runId);
          return run ? send(200, { run }) : send(404, { error: 'run not found' });
        }
        if (runId && req.method === 'GET') {
          const run = runs.get(runId);
          return run ? send(200, { run }) : send(404, { error: 'run not found' });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'integrations') {
        if (seg.length === 2 && req.method === 'GET') {
          return send(200, integrations.getIntegrations(store));
        }
        if (seg.length === 2 && req.method === 'POST') {
          const body = (await readJson(req)) as integrations.IntegrationsInput;
          const next = integrations.saveIntegrations(store, body ?? {});
          store.addEvent({ kind: 'integration', title: 'integrations updated' });
          return send(200, next);
        }
        if (seg[2] === 'export' && req.method === 'POST') {
          const body = (await readJson(req)) as { target?: string; path?: string; title?: string };
          const result = await integrations.exportReport(store, body ?? {});
          if (result.ok) {
            store.addEvent({
              kind: 'integration',
              title: `exported report to ${result.target}`,
              detail: result.path || result.url,
            });
          }
          return send(result.ok ? 200 : 400, result);
        }
        return send(405, { error: 'method not allowed' });
      }

      // Outbound connectors: Slack, Discord and generic JSON webhooks.
      if (seg[0] === 'api' && seg[1] === 'connectors') {
        if (seg.length === 2 && req.method === 'GET') {
          return send(200, { connectors: connectors.listConnectors(store) });
        }
        if (seg.length === 2 && req.method === 'POST') {
          const body = (await readJson(req)) as connectors.ConnectorInput;
          try {
            const connector = connectors.saveConnector(store, body ?? {});
            store.addEvent({ kind: 'integration', title: `saved ${connector.name}` });
            return send(200, { connector, connectors: connectors.listConnectors(store) });
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        const id = seg[2] ? decodeURIComponent(seg[2]) : '';
        if (id && seg.length === 3 && req.method === 'DELETE') {
          return send(200, { ok: connectors.deleteConnector(store, id), connectors: connectors.listConnectors(store) });
        }
        if (id && seg[3] === 'test' && req.method === 'POST') {
          const result = await connectors.testConnector(store, id);
          return send(result.ok ? 200 : 400, result);
        }
        // Send one message through a connector (email today, payload elsewhere).
        if (id && seg[3] === 'send' && req.method === 'POST') {
          const body = (await readJson(req).catch(() => ({}))) as {
            to?: string; subject?: string; text?: string;
          };
          const connector = connectors.listConnectors(store).find((x) => x.id === id);
          if (!connector) return send(404, { error: 'no such connector' });
          const result = await connectors.sendConnector(connector, body?.text ?? '', {
            to: body?.to, subject: body?.subject,
          });
          if (result.ok) store.addEvent({ kind: 'integration', title: `sent mail via ${connector.name}` });
          return send(result.ok ? 200 : 400, result);
        }
        // Read-only mailbox access over IMAP.
        if (id && seg[3] === 'inbox' && req.method === 'POST') {
          const body = (await readJson(req).catch(() => ({}))) as { query?: string; limit?: number; mailbox?: string };
          try {
            return send(200, await connectors.readInbox(store, id, body ?? {}));
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        if (id && seg[3] === 'message' && req.method === 'POST') {
          const body = (await readJson(req).catch(() => ({}))) as { uid?: number; mailbox?: string };
          try {
            return send(200, await connectors.readMessage(store, id, Number(body?.uid), body?.mailbox));
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        return send(405, { error: 'method not allowed' });
      }

      // Reusable working instructions: built-in frontend/backend plus user
      // markdown skills in ~/.config/ptype/skills/.
      if (seg[0] === 'api' && seg[1] === 'skills') {
        if (req.method === 'GET' && seg.length === 2) {
          return send(200, { skills: skills.listSkills() });
        }
        if (req.method === 'POST' && seg.length === 2) {
          const body = (await readJson(req)) as { name?: string; description?: string; triggers?: string[] | string; body?: string };
          try {
            return send(201, { skill: skills.saveSkill(body), skills: skills.listSkills() });
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        const id = seg[2] ? decodeURIComponent(seg[2]) : '';
        if (id && req.method === 'GET' && seg.length === 3) {
          const skill = skills.getSkill(id);
          return skill ? send(200, { skill }) : send(404, { error: 'skill not found' });
        }
        if (id && req.method === 'PUT' && seg.length === 3) {
          const body = (await readJson(req)) as { name?: string; description?: string; triggers?: string[] | string; body?: string };
          try {
            return send(200, { skill: skills.saveSkill(body, id), skills: skills.listSkills() });
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        if (id && req.method === 'DELETE' && seg.length === 3) {
          try {
            return send(200, { ok: skills.deleteSkill(id), skills: skills.listSkills() });
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'config') {
        const host = req.headers.host ?? 'localhost:8787';
        if (req.method === 'GET') {
          return send(200, {
            ...getProvider(),
            configured: isConfigured(),
            workspace: rootDir(),
            mcp: `http://${host}/mcp`,
            contextLength: await contextLength(),
          });
        }
        if (req.method === 'POST') {
          const body = (await readJson(req)) as {
            kind?: string;
            baseUrl?: string;
            url?: string;
            model?: string;
            apiKey?: string;
          };
          // The console sends `url`; older callers send `baseUrl`. Accept both.
          const next = setProvider({
            kind: body.kind as never,
            url: body.baseUrl ?? body.url,
            model: body.model,
            apiKey: body.apiKey,
          });
          store.addEvent({ kind: 'provider', title: `provider → ${next.kind}:${next.model}`, detail: next.url });
          return send(200, {
            ...next,
            configured: isConfigured(),
            workspace: rootDir(),
            mcp: `http://${host}/mcp`,
            contextLength: await contextLength(),
          });
        }
      }
      if (seg[0] === 'api' && seg[1] === 'subagents' && req.method === 'GET') {
        return send(200, { agents: listSubagents() });
      }

      // Background shell jobs, so a surface can show what is still running.
      if (seg[0] === 'api' && seg[1] === 'background' && req.method === 'GET') {
        return send(200, {
          jobs: listJobs()
            .filter((job) => job.status === 'running')
            .map((job) => ({
              id: job.id,
              command: job.command,
              url: job.url ?? '',
              startedAt: job.startedAt,
            })),
        });
      }

      // What the debugger can attach to, and whether it is attached now.
      if (seg[0] === 'api' && seg[1] === 'dap' && req.method === 'GET') {
        const adapters = availableAdapters();
        const probes = await Promise.all(adapters.map((a) => runShellAsync(rootDir(), a.probe, { timeoutMs: 5_000 })));
        return send(200, {
          adapters: adapters.map((a, i) => ({ language: a.language, installed: probes[i].ok })),
          session: sessionInfo(),
        });
      }

      // One place to answer "why is it not working": the things a turn has to
      // discover one failed command at a time.
      if (seg[0] === 'api' && seg[1] === 'doctor' && req.method === 'GET') {
        const probe = async (cmd: string, timeoutMs = 4_000) => {
          const r = await runShellAsync(rootDir(), cmd, { timeoutMs });
          return { ok: r.ok, output: r.output.trim().split('\n')[0] ?? '' };
        };
        const adapters = availableAdapters();
        const adapterProbes = await Promise.all(adapters.map((a) => probe(a.probe, 6_000)));
        const usable = adapters.filter((_, i) => adapterProbes[i].ok).map((a) => a.language);
        const [docker, git, node] = await Promise.all([
          probe('docker --version && (docker info >/dev/null 2>&1 && echo daemon-up || echo daemon-down)', 6_000),
          probe('git --version'),
          probe('node --version'),
        ]);
        const provider = getProvider();
        return send(200, {
          checks: [
            { name: 'engine', ok: true, detail: `listening on ${req.headers.host ?? 'localhost'}` },
            { name: 'provider', ok: Boolean(provider.model), detail: `${provider.kind} · ${provider.model || 'none'}` },
            { name: 'database', ok: true, detail: resolveDbPath() },
            { name: 'node', ok: node.ok, detail: node.output || 'not found' },
            { name: 'git', ok: git.ok, detail: git.output || 'not found' },
            {
              name: 'debug',
              ok: usable.length > 0,
              detail: usable.length
                ? usable.join(', ')
                : `no adapter — ${adapters[0]?.probe ? 'pip install debugpy for python' : 'none configured'}`,
            },
            {
              name: 'docker',
              ok: docker.ok && !/daemon-down/.test(docker.output),
              detail: docker.ok
                ? /daemon-up/.test(docker.output)
                  ? `${docker.output.replace(/daemon-up.*/, '').trim()} · daemon up`
                  : `${docker.output.replace(/daemon-down.*/, '').trim()} · daemon down`
                : docker.output || 'not installed',
            },
          ],
        });
      }

      if (seg[0] === 'api' && seg[1] === 'chat-todos' && req.method === 'GET') {
        const chat = url.searchParams.get('chat') ?? '';
        if (!chat) return send(400, { error: 'chat required' });
        return send(200, { items: readChatTodos(chat) });
      }

      // A page's own title and description, for a local app saving a link.
      // The fetch happens here, on this machine, so a file:// page is not
      // stopped by CORS and no third-party proxy sees the URL.
      if (seg[0] === 'api' && seg[1] === 'fetch' && req.method === 'POST') {
        const body = (await readJson(req)) as { url?: string };
        const reply = await fetchUrl(String(body.url ?? ''), 'html');
        if (!reply.ok) return send(502, { error: reply.output });
        const html = reply.output.slice(0, 400_000);
        return send(200, { url: reply.url, title: pageTitle(html), description: pageDescription(html) });
      }

      if (seg[0] === 'api' && seg[1] === 'todos') {
        if (req.method === 'GET' && seg.length === 2) return send(200, { items: todos.listTodos(store) });
        if (req.method === 'POST' && seg.length === 2) {
          const body = (await readJson(req)) as { text?: string };
          const todo = todos.addTodo(store, body.text ?? '');
          if (!todo) return send(400, { error: 'text required' });
          return send(201, { item: todo, items: todos.listTodos(store) });
        }
        if (req.method === 'POST' && seg[2] === 'clear') {
          return send(200, { removed: todos.clearDone(store), items: todos.listTodos(store) });
        }
        if (seg[2] && req.method === 'PATCH') {
          const body = (await readJson(req)) as { text?: string; done?: boolean };
          const item = todos.updateTodo(store, seg[2], { text: body.text, done: body.done });
          if (!item) return send(404, { error: 'no such todo' });
          return send(200, { item, items: todos.listTodos(store) });
        }
        if (seg[2] && req.method === 'DELETE') {
          const ok = todos.removeTodo(store, seg[2]);
          return ok ? send(200, { ok, items: todos.listTodos(store) }) : send(404, { error: 'no such todo' });
        }
        return send(405, { error: 'method not allowed' });
      }

      // Per-person UI state the shell keeps (theme, mode, folders). Stored in
      // the same SQLite file as everything else, under a `ui.` prefix so it can
      // never collide with engine settings such as llm_provider.
      if (seg[0] === 'api' && seg[1] === 'ui') {
        if (req.method === 'GET' && seg.length === 2) {
          const ui: Record<string, unknown> = {};
          for (const row of store.allSettings()) {
            if (!row.key.startsWith('ui.')) continue;
            const name = row.key.slice(3);
            try {
              ui[name] = JSON.parse(row.value);
            } catch {
              ui[name] = row.value;
            }
          }
          return send(200, { ui });
        }
        if (req.method === 'PUT' && seg[2]) {
          const name = decodeURIComponent(seg[2]);
          if (!/^[a-z][a-z0-9_-]{0,31}$/i.test(name)) return send(400, { error: 'bad key' });
          const body = (await readJson(req)) as { value?: unknown };
          if (body?.value === undefined) return send(400, { error: 'value required' });
          store.putSetting(`ui.${name}`, JSON.stringify(body.value));
          return send(200, { ok: true, key: name });
        }
        if (req.method === 'DELETE' && seg[2]) {
          store.delSetting(`ui.${decodeURIComponent(seg[2])}`);
          return send(200, { ok: true });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'settings') {
        if (req.method === 'GET' && seg.length === 2) {
          return send(200, { ...settingsState(), settings: readSettings() });
        }
        if (req.method === 'POST' && seg.length === 2) {
          // A merge, not a replace: the desktop writes its own section.
          const body = (await readJson(req)) as { app?: Record<string, unknown>; chat?: Record<string, unknown> };
          return send(200, { ...settingsState(), settings: patchSettings({ app: body.app, chat: body.chat }) });
        }
        if (seg[2] === 'open' && req.method === 'POST') {
          const p = getProvider();
          const g = readSettings().auth?.google ?? {};
          // Seed it with what the app already knows, so the file opens with
          // real values instead of an empty template.
          seedSettings({
            engine: { base: `http://${req.headers.host ?? '127.0.0.1:8787'}` },
            model: { kind: p.kind, url: p.url, model: p.model, apiKey: p.apiKey ?? '' },
            chat: { systemPrompt: '', startPlaceholder: 'Ask proto Engine to build something…' },
            auth: { google: { clientId: g.clientId ?? '', clientSecret: g.clientSecret ?? '' } },
          });
          openInEditor(settingsPath());
          return send(200, { ok: true, path: settingsPath() });
        }
        if (seg[2] === 'reload' && req.method === 'POST') {
          const file = readSettings();
          if (file.model?.kind) {
            setProvider({
              kind: file.model.kind as never,
              url: file.model.url,
              model: file.model.model,
              apiKey: file.model.apiKey,
            });
          }
          const google = file.auth?.google;
          if (google) auth.setGoogleConfig(store, google.clientId ?? '', google.clientSecret ?? '');
          return send(200, { ...settingsState(), settings: file, provider: getProvider() });
        }
        return send(404, { error: 'not found' });
      }

      if (seg[0] === 'api' && seg[1] === 'models' && seg[2] === 'probe' && req.method === 'POST') {
        const body = (await readJson(req)) as { kind?: string; url?: string; apiKey?: string };
        return send(200, await probeModels({ kind: body.kind as never, url: body.url, apiKey: body.apiKey }));
      }

      if (seg[0] === 'api' && seg[1] === 'models' && req.method === 'GET') {
        return send(200, {
          models: await listModels(),
          recommended: recommendedModels(),
          provider: getProvider(),
          configured: isConfigured(),
          contextLength: await contextLength(),
          catalog: { brands: BRANDS, models: MODELS, ramGb: systemRamGb() },
        });
      }

      if (seg[0] === 'api' && seg[1] === 'lsp') {
        if (req.method === 'GET') return send(200, { servers: lsp.availableServers(), workspace: rootDir() });
        if (req.method === 'POST') {
          const body = (await readJson(req)) as { op?: string; path?: string; line?: number; col?: number; project_id?: string };
          if (!body?.path) return send(400, { error: 'path required' });
          const project = body.project_id ? store.project(body.project_id) : undefined;
          const dir = project ? projectDir(project) : rootDir();
          const op = body.op ?? 'diagnostics';
          const result =
            op === 'definition'
              ? await lsp.definition(dir, body.path, body.line, body.col)
              : op === 'references'
                ? await lsp.references(dir, body.path, body.line, body.col)
                : op === 'hover'
                  ? await lsp.hover(dir, body.path, body.line, body.col)
                  : op === 'symbols'
                    ? await lsp.symbols(dir, body.path)
                    : await lsp.diagnostics(dir, body.path);
          return send(200, { op, path: body.path, ok: result.ok, result: result.output });
        }
      }

      if (seg[0] === 'api' && seg[1] === 'porch') {
        if (req.method === 'GET' && seg.length === 2) {
          return send(200, porch.porchState(store));
        }
        if (seg[2] === 'open' && req.method === 'POST') {
          try {
            await porch.startPorch(store);
          } catch (err) {
            return send(409, { error: `Could not open the Porch: ${(err as Error).message}` });
          }
          return send(200, porch.porchState(store));
        }
        if (seg[2] === 'close' && req.method === 'POST') {
          porch.stopPorch();
          return send(200, porch.porchState(store));
        }
        if (seg[2] === 'nearby' && req.method === 'GET') {
          return send(200, { rooms: await porch.nearby(url.searchParams.get('fresh') === '1') });
        }
        if (seg[2] === 'join' && req.method === 'POST') {
          const body = (await readJson(req)) as { url?: string };
          try {
            const result = await porch.joinRemote(store, body?.url ?? '');
            if (!result.ok) return send(400, { error: result.error ?? 'Could not knock.' });
            return send(200, { ok: true, ...porch.porchState(store) });
          } catch (err) {
            return send(502, { error: (err as Error).message });
          }
        }
        if (seg[2] === 'leave' && req.method === 'POST') {
          porch.cancelOutbound();
          return send(200, porch.porchState(store));
        }
        if (seg[2] === 'name' && req.method === 'PUT') {
          const body = (await readJson(req)) as { name?: string };
          return send(200, { roomName: porch.setRoomName(store, body?.name ?? '') });
        }
        if (seg[2] === 'host' && req.method === 'POST') {
          const link = porch.porchState(store).hostUrl;
          if (!link) return send(400, { error: 'the porch is not open' });
          auth.openUrl(link);
          return send(200, { ok: true, url: link });
        }
        if (seg[2] === 'room' && req.method === 'POST') {
          const body = (await readJson(req)) as { open?: boolean };
          return send(200, { room: porch.closeRoom(body?.open !== false) });
        }
        if ((seg[2] === 'allow' || seg[2] === 'deny') && req.method === 'POST') {
          const body = (await readJson(req)) as { id?: string };
          const ok = porch.decide(body?.id ?? '', seg[2] === 'allow');
          if (ok) {
            const request = porch.statusOf(body?.id ?? '');
            store.addEvent({
              kind: 'porch',
              title: `${seg[2] === 'allow' ? 'let in' : 'turned away'} @${request?.handle ?? 'someone'}`,
            });
          }
          return send(ok ? 200 : 404, { ok, ...porch.porchState(store) });
        }
        if (seg[2] === 'kick' && req.method === 'POST') {
          const body = (await readJson(req)) as { id?: string };
          return send(200, { ok: porch.kick(body?.id ?? ''), ...porch.porchState(store) });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'auth') {
        if (req.method === 'GET' && seg.length === 2) {
          return send(200, { account: auth.account(store) ?? null, providers: auth.providers(store) });
        }
        if (seg[2] === 'config' && req.method === 'PUT') {
          const body = (await readJson(req)) as { githubClientId?: string; googleClientId?: string; googleClientSecret?: string };
          if (body?.githubClientId !== undefined) auth.setClientId(store, body.githubClientId);
          if (body?.googleClientId !== undefined || body?.googleClientSecret !== undefined) {
            auth.setGoogleConfig(store, body?.googleClientId ?? '', body?.googleClientSecret ?? '');
            patchSettings({
              auth: { google: { clientId: body?.googleClientId ?? '', clientSecret: body?.googleClientSecret ?? '' } },
            });
          }
          return send(200, { providers: auth.providers(store) });
        }
        if (seg[2] === 'device' && seg[3] === 'start' && req.method === 'POST') {
          try {
            const started = await auth.beginDeviceFlow(store);
            if ('error' in started) return send(400, { error: started.error });
            return send(200, started);
          } catch (err) {
            return send(502, { error: (err as Error).message });
          }
        }
        if (seg[2] === 'device' && seg[3] === 'poll' && req.method === 'POST') {
          try {
            const result = await auth.pollDeviceFlow(store);
            if (result.status === 'complete' && result.account) {
              store.addEvent({ kind: 'auth', title: `signed in as @${result.account.login}`, detail: result.account.provider });
            }
            return send(200, result);
          } catch (err) {
            return send(502, { error: (err as Error).message });
          }
        }
        if (seg[2] === 'device' && seg[3] === 'open' && req.method === 'POST') {
          auth.openVerification();
          return send(200, { ok: true });
        }
        if (seg[2] === 'signout' && req.method === 'POST') {
          const who = auth.account(store);
          auth.signOut(store);
          if (who) store.addEvent({ kind: 'auth', title: `signed out @${who.login}`, detail: who.provider });
          return send(200, { ok: true });
        }
        if (seg[2] === 'google' && seg[3] === 'result' && req.method === 'GET') {
          return send(200, auth.googleResult());
        }
        if (seg[2] === 'google' && seg[3] === 'check' && req.method === 'POST') {
          try {
            return send(200, await auth.googleClientKind(store));
          } catch (err) {
            return send(502, { kind: 'unknown', message: (err as Error).message });
          }
        }
        if (seg[2] === 'google' && seg[3] === 'start' && req.method === 'POST') {
          const started = auth.beginGoogle(store);
          if ('error' in started) return send(400, { error: started.error });
          auth.openUrl(started.url);
          return send(200, { ok: true, url: started.url });
        }
        if (seg[2] === 'google' && seg[3] === 'callback' && req.method === 'GET') {
          const code = url.searchParams.get('code') ?? '';
          const state = url.searchParams.get('state') ?? '';
          try {
            const r = await auth.googleCallback(store, code, state);
            if (r.ok && r.account) {
              store.addEvent({ kind: 'auth', title: `signed in as @${r.account.handle ?? r.account.login}`, detail: 'google' });
            }
            res.writeHead(200, { ...CORS, 'content-type': 'text/html; charset=utf-8' });
            res.end(
              auth.callbackPage(
                r.ok,
                r.ok ? `You're signed in as @${r.account?.handle ?? ''}. You can close this tab.` : r.error ?? 'Something went wrong.',
              ),
            );
            return;
          } catch (err) {
            res.writeHead(200, { ...CORS, 'content-type': 'text/html; charset=utf-8' });
            res.end(auth.callbackPage(false, (err as Error).message));
            return;
          }
        }
        if (seg[2] === 'handle' && req.method === 'POST') {
          const body = (await readJson(req)) as { handle?: string };
          const acct = auth.setHandle(store, body?.handle ?? '');
          if (!acct) return send(400, { error: 'pick a handle — letters, numbers, - or _' });
          store.addEvent({ kind: 'auth', title: `handle set to @${acct.handle}` });
          return send(200, { account: acct });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'jobs') {
        if (req.method === 'GET' && seg.length === 2) {
          return send(200, { jobs: store.jobs() });
        }
        if (req.method === 'POST' && seg.length === 2) {
          const body = (await readJson(req)) as { prompt?: string };
          const prompt = (body?.prompt ?? '').trim();
          if (!prompt) return send(400, { error: 'prompt required' });
          const id = jobs.startJob(store, prompt);
          store.addEvent({ kind: 'job', title: 'started a background chat', detail: prompt.slice(0, 100) });
          return send(201, { job: store.job(id) });
        }
        if (seg[2] === 'stop-all' && req.method === 'POST') {
          const stopped = jobs.stopAll(store);
          store.addEvent({ kind: 'job', title: `stopped ${stopped} background chat${stopped === 1 ? '' : 's'}` });
          return send(200, { ok: true, stopped });
        }
        const jobId = seg[2] ? decodeURIComponent(seg[2]) : '';
        if (jobId && seg[3] === 'stop' && req.method === 'POST') {
          jobs.stopJob(store, jobId);
          return send(200, { job: store.job(jobId) });
        }
        if (jobId && req.method === 'DELETE') {
          store.deleteJob(jobId);
          return send(200, { ok: true });
        }
        if (jobId && req.method === 'GET') {
          const job = store.job(jobId);
          if (!job) return send(404, { error: 'job not found' });
          return send(200, { job });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'billing') {
        if (req.method === 'GET' && seg.length === 2) {
          const license = billing.summary(store);
          return send(200, {
            plans: billing.plans(store),
            license,
            capabilities: billing.capabilities(license.verified ? license.plan : 'base'),
            limits: billing.limits(store),
          });
        }
        if (seg[2] === 'license') {
          if (req.method === 'PUT' || req.method === 'POST') {
            const body = (await readJson(req)) as { key?: string };
            const license = billing.setKey(store, String(body?.key ?? ''));
            if (!license.signed) {
              return send(400, { error: license.error ?? 'invalid licence key', license });
            }
            store.addEvent({
              kind: 'billing',
              title: license.verified
                ? `licence on file (${license.plan ?? 'unknown'})`
                : `licence expired (${license.plan ?? 'unknown'})`,
            });
            return send(200, {
              license,
              capabilities: billing.capabilities(license.verified ? license.plan : 'base'),
              limits: billing.limits(store),
            });
          }
          if (req.method === 'DELETE') {
            return send(200, { license: billing.clearKey(store), limits: billing.limits(store) });
          }
        }
        if (seg[2] === 'checkout' && req.method === 'POST') {
          const body = (await readJson(req)) as { plan?: string; ref?: string };
          const r = billing.checkoutUrl(store, String(body?.plan ?? ''), body?.ref);
          if (r.error) return send(400, { error: r.error });
          billing.openExternal(String(r.url));
          return send(200, { url: r.url });
        }
        if (seg[2] === 'links' && req.method === 'PUT') {
          const body = (await readJson(req)) as { spark?: string; pro?: string; team?: string };
          if (typeof body?.spark === 'string') billing.setCheckout(store, 'spark', body.spark);
          if (typeof body?.pro === 'string') billing.setCheckout(store, 'pro', body.pro);
          if (typeof body?.team === 'string') billing.setCheckout(store, 'team', body.team);
          return send(200, { plans: billing.plans(store) });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'plugins') {
        if (req.method === 'GET' && seg.length === 2) {
          return send(200, { plugins: store.plugins(), catalog: CATALOG });
        }
        if (req.method === 'POST' && seg.length === 2) {
          const body = (await readJson(req)) as { id?: string };
          const entry = body?.id ? catalogEntry(body.id) : undefined;
          if (!entry) return send(404, { error: 'plugin not in the marketplace' });
          const plugin = store.installPlugin(entry);
          store.addEvent({ kind: 'plugin', title: `installed “${entry.name}”`, detail: entry.category });
          return send(201, plugin);
        }
        const pluginId = seg[2] ? decodeURIComponent(seg[2]) : '';
        if (pluginId && req.method === 'PUT' && seg.length === 3) {
          const body = (await readJson(req)) as { enabled?: boolean };
          const plugin = store.setPluginEnabled(pluginId, !!body?.enabled);
          if (!plugin) return send(404, { error: 'plugin not found' });
          store.addEvent({ kind: 'plugin', title: `${body?.enabled ? 'enabled' : 'disabled'} “${plugin.name}”`, detail: plugin.category });
          return send(200, plugin);
        }
        if (pluginId && req.method === 'DELETE' && seg.length === 3) {
          const gone = store.plugin(pluginId);
          if (!store.removePlugin(pluginId)) return send(404, { error: 'plugin not found' });
          if (gone) store.addEvent({ kind: 'plugin', title: `removed “${gone.name}”`, detail: gone.category });
          return send(200, { ok: true });
        }
        return send(405, { error: 'method not allowed' });
      }

      // Inspect and reveal a request's declared result path. This is deliberately
      // read-only: the result path names the destination, it does not create it.
      if (seg[0] === 'api' && seg[1] === 'path') {
        if (req.method === 'GET' && seg.length === 2) {
          const target = url.searchParams.get('path') ?? '';
          if (!target.trim()) return send(400, { error: 'path required' });
          return send(200, pathInfo(target));
        }
        if (req.method === 'POST' && seg[2] === 'reveal') {
          const body = (await readJson(req)) as { path?: string };
          if (!body?.path?.trim()) return send(400, { error: 'path required' });
          revealPath(body.path);
          return send(200, { ok: true });
        }
        if (req.method === 'POST' && seg[2] === 'open') {
          const body = (await readJson(req)) as { path?: string };
          if (!body?.path?.trim()) return send(400, { error: 'path required' });
          openPath(body.path);
          return send(200, { ok: true });
        }
        return send(405, { error: 'method not allowed' });
      }

      // CHATCONTEXT.md: what every agent in a chat should know, on disk beside
      // the chat's own log so it survives the app and can be read by hand.
      if (seg[0] === 'api' && seg[1] === 'chats' && seg[2] && seg[3] === 'context') {
        const chat = store.chat(seg[2]);
        if (!chat) return send(404, { error: 'chat not found' });
        const project = store.project(chat.project_id);
        if (!project) return send(404, { error: 'project not found' });
        const dir = join(projectDir(project), 'chats');
        const file = join(dir, `${chat.id.replace(/[^a-z0-9_-]+/gi, '-')}.context.md`);
        if (req.method === 'GET') {
          try {
            return send(200, { text: readFileSync(file, 'utf8'), path: file });
          } catch {
            return send(200, { text: '', path: file });
          }
        }
        if (req.method === 'POST') {
          const body = (await readJson(req)) as { text?: string };
          const text = String(body?.text ?? '').slice(0, 200_000);
          mkdirSync(dir, { recursive: true });
          writeFileSync(file, text, 'utf8');
          return send(200, { ok: true, path: file });
        }
      }

      // Chat logs: one markdown file per conversation in the project's chats/.
      if (seg[0] === 'api' && seg[1] === 'chats' && seg[2] === 'log' && req.method === 'POST') {
        const body = (await readJson(req)) as {
          projectId?: string;
          chatId?: string;
          title?: string;
          user?: string;
          assistant?: string;
          userTs?: number;
          work?: Array<{
            tool?: string;
            label?: string;
            result?: string;
            kind?: string;
            diff?: { path?: string; before?: string; after?: string };
            cards?: Array<{ image?: string; title?: string; description?: string; source?: string }>;
          }>;
        };
        const project = body?.projectId ? store.project(body.projectId) : undefined;
        if (!project) return send(404, { error: 'project not found' });
        if (!body.user?.trim() && !body.assistant?.trim()) return send(400, { error: 'empty chat turn' });
        try {
          const saved = await saveChatTurn(store, project, {
            projectId: project.id,
            chatId: body.chatId ?? '',
            title: body.title,
            user: body.user ?? '',
            assistant: body.assistant ?? '',
            // A turn's record is the whole turn: the step, the diff it wrote
            // and the pictures it showed. Kept as JSON so a reopened chat can
            // draw exactly what the live one drew.
            work: Array.isArray(body.work)
              ? body.work
                  .filter((step) => step && (step.label || step.tool))
                  .slice(-60)
                  .map((step) => {
                    const out: Record<string, unknown> = {
                      tool: typeof step.tool === 'string' ? step.tool : undefined,
                      label: String(step.label ?? step.tool ?? '').slice(0, 400),
                      result: typeof step.result === 'string' ? step.result.slice(0, 2000) : undefined,
                    };
                    if (step.kind) out.kind = String(step.kind).slice(0, 24);
                    if (step.diff && typeof step.diff === 'object') {
                      out.diff = {
                        path: String(step.diff.path ?? '').slice(0, 400),
                        before: String(step.diff.before ?? '').slice(0, 40_000),
                        after: String(step.diff.after ?? '').slice(0, 40_000),
                      };
                    }
                    if (Array.isArray(step.cards) && step.cards.length) {
                      out.cards = step.cards.slice(0, 8).map((c) => ({
                        image: String(c?.image ?? '').slice(0, 2_000),
                        title: String(c?.title ?? '').slice(0, 200),
                        description: String(c?.description ?? '').slice(0, 400),
                        source: String(c?.source ?? '').slice(0, 2_000),
                      }));
                    }
                    return out;
                  })
              : undefined,
            userTs: Number.isFinite(Number(body.userTs)) ? Number(body.userTs) : undefined,
          });
          return send(200, saved);
        } catch (err) {
          return send(500, { error: (err as Error).message });
        }
      }

      if (seg[0] === 'api' && seg[1] === 'chats' && seg[2] && seg[3] === 'rename' && req.method === 'POST') {
        const chat = store.chat(decodeURIComponent(seg[2]));
        if (!chat) return send(404, { error: 'chat not found' });
        const project = store.project(chat.project_id);
        if (!project) return send(404, { error: 'project not found' });
        const body = (await readJson(req)) as { title?: string };
        if (!body?.title?.trim()) return send(400, { error: 'title required' });
        try {
          return send(200, renameChatLog(store, project, chat, body.title));
        } catch (err) {
          return send(500, { error: (err as Error).message });
        }
      }

      if (seg[0] === 'api' && seg[1] === 'projects' && seg[2] && seg[3] === 'chats' && req.method === 'GET') {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        return send(200, { chats: store.chats(project.id) });
      }

      // Search every saved conversation, not just the open one.
      if (seg[0] === 'api' && seg[1] === 'chats' && seg.length === 2 && req.method === 'GET') {
        const limit = Number(url.searchParams.get('limit') ?? 60);
        return send(200, { chats: store.recentChats(Number.isFinite(limit) ? limit : 60) });
      }

      if (seg[0] === 'api' && seg[1] === 'chats' && seg[2] === 'search' && req.method === 'GET') {
        const q = url.searchParams.get('q') ?? '';
        if (q.trim().length < 2) return send(200, { results: [] });
        const results = store.searchChats(q).map((row) => ({
          ...row,
          project: store.project(row.project_id)?.title ?? '',
          snippet: (() => {
            const text = row.text.replace(/\s+/g, ' ').trim();
            const at = text.toLowerCase().indexOf(q.trim().toLowerCase());
            if (at < 0) return text.slice(0, 160);
            const from = Math.max(0, at - 60);
            return `${from ? '…' : ''}${text.slice(from, at + 120)}${from + 120 < text.length ? '…' : ''}`;
          })(),
        }));
        return send(200, { results });
      }

      if (seg[0] === 'api' && seg[1] === 'chats' && seg[2] && req.method === 'GET') {
        const chat = store.chat(decodeURIComponent(seg[2]));
        if (!chat) return send(404, { error: 'chat not found' });
        return send(200, { chat, messages: store.chatMessages(chat.id) });
      }

      if (seg[0] === 'api' && seg[1] === 'chats' && seg[2] && req.method === 'DELETE') {
        const chat = store.chat(decodeURIComponent(seg[2]));
        if (!chat) return send(404, { error: 'chat not found' });
        return send(200, { ok: deleteChatLog(store, chat) });
      }

      // A run in full: the conversation, its actions and every file it wrote.
      if (seg[0] === 'api' && seg[1] === 'threads' && seg[2] && req.method === 'GET') {
        const todoId = decodeURIComponent(seg[2]);
        const thread = store.thread(todoId);
        if (!thread) return send(404, { error: 'thread not found' });
        const found = store.todo(todoId);
        return send(200, {
          thread,
          diffs: store.diffs(todoId),
          result_path: found?.todo.result_path ?? '',
        });
      }

      // The real workspace the agent wrote into: browse it, reveal it in Finder.
      if (seg[0] === 'api' && seg[1] === 'workspace' && seg[2]) {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        const dir = projectDir(project);
        if (req.method === 'GET' && seg.length === 3) {
          return send(200, { dir, files: tree(dir) });
        }
        if (req.method === 'POST' && (seg[3] === 'reveal' || seg[3] === 'open')) {
          const body = (await readJson(req)) as { path?: string };
          if (!body?.path) return send(400, { error: 'path required' });
          try {
            if (seg[3] === 'reveal') reveal(dir, body.path);
            else openFile(dir, body.path);
            return send(200, { ok: true });
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        return send(405, { error: 'method not allowed' });
      }

      // Open a real repository in an isolated worktree and attach it to a
      // project. The original checkout is never touched; the worktree lives
      // under ~/ptype/repos/<slug>-<hash> on a ptype/<slug> branch.
      if (seg[0] === 'api' && seg[1] === 'projects' && seg[2] === 'open' && req.method === 'POST') {
        const body = (await readJson(req)) as {
          path?: string;
          mode?: 'worktree' | 'direct';
          branch?: string;
          title?: string;
          description?: string;
        };
        const input = (body?.path ?? '').trim();
        if (!input) return send(400, { error: 'path required' });
        try {
          const opened = openRepo(input, { mode: body?.mode, branch: body?.branch });
          const existing = store.projectByRepo(opened.repo);
          if (existing) {
            store.setProjectRoot(existing.id, opened);
            store.setProjectCommands(existing.id, opened.commands);
            const project = store.project(existing.id);
            return send(200, { project, opened, reused: true });
          }
          const title = (body?.title ?? '').trim() || opened.name;
          const description = (body?.description ?? '').trim() || `Repository: ${opened.repo}`;
          const project = store.createProject(title, description, undefined, undefined, 'dev-demo');
          store.setProjectRoot(project.id, opened);
          store.setProjectCommands(project.id, opened.commands);
          store.addEvent({
            kind: 'project',
            title: `opened “${opened.name}” from ${opened.repo}`,
            detail: `${opened.mode === 'worktree' ? 'worktree' : 'checkout'} on ${opened.branch} → ${opened.root}`,
            project_id: project.id,
          });
          return send(201, { project: store.project(project.id), opened, reused: false });
        } catch (err) {
          const message = (err as Error).message;
          // Not every workspace is a repository. A plain folder still deserves
          // a project: without one the agent has no root to work in, tools fall
          // back to whatever directory the engine started in, and turns are not
          // saved at all.
          if (/not a git repository/i.test(message)) {
            const root = resolve(input);
            const existing = store.projectByRepo(root);
            if (existing) {
              store.setProjectRoot(existing.id, { root, repo: root, branch: '' });
              return send(200, { project: store.project(existing.id), reused: true, plain: true });
            }
            const title = (body?.title ?? '').trim() || basename(root);
            const project = store.createProject(
              title,
              (body?.description ?? '').trim() || `Folder: ${root}`,
              undefined,
              undefined,
              'dev-demo',
            );
            store.setProjectRoot(project.id, { root, repo: root, branch: '' });
            store.addEvent({ kind: 'project', title: `opened “${title}”`, detail: root, project_id: project.id });
            return send(201, { project: store.project(project.id), reused: false, plain: true });
          }
          return send(400, { error: message });
        }
      }

      // Initialize a plain folder as a repository (and optionally on GitHub),
      // streaming each step so the setup modal can show real progress.
      if (seg[0] === 'api' && seg[1] === 'repos' && seg[2] === 'init' && req.method === 'POST') {
        const body = (await readJson(req)) as {
          path?: string;
          name?: string;
          visibility?: 'private' | 'public';
          github?: boolean;
        };
        res.writeHead(200, {
          ...CORS,
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        try {
          for await (const event of setupRepository(store, body ?? {})) {
            res.write(`data: ${JSON.stringify(event)}\n\n`);
          }
        } catch (err) {
          res.write(`data: ${JSON.stringify({ step: 'project', status: 'error', label: (err as Error).message, progress: 100 })}\n\n`);
        } finally {
          res.end();
        }
        return;
      }

      // Any repository's status without opening it (used by the folder picker).
      if (seg[0] === 'api' && seg[1] === 'repos' && seg[2] === 'inspect' && req.method === 'POST') {
        const body = (await readJson(req)) as { path?: string };
        if (!body?.path?.trim()) return send(400, { error: 'path required' });
        try {
          return send(200, { repo: repoInfo(body.path), commands: commandsFor(body.path) });
        } catch (err) {
          return send(400, { error: (err as Error).message });
        }
      }

      // A project's own commands, and the background dev server that uses them.
      if (seg[0] === 'api' && seg[1] === 'projects' && seg[2] && seg[3] === 'git' && req.method === 'GET') {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        const dir = projectDir(project);
        const limit = Number(url.searchParams.get('limit') ?? 30);
        const branch = project.branch || gitBranch(dir);
        return send(200, { dir, branch, commits: gitLog(dir, limit) });
      }

      // A project's recorded writes and the rewind operation that undoes them.
      if (seg[0] === 'api' && seg[1] === 'projects' && seg[2] && seg[3] === 'changes' && req.method === 'GET') {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        const limit = Number(url.searchParams.get('limit') ?? 100);
        return send(200, { changes: store.changes(project.id, Number.isFinite(limit) ? limit : 100) });
      }

      if (seg[0] === 'api' && seg[1] === 'projects' && seg[2] && seg[3] === 'rewind' && req.method === 'POST') {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        if (runs.active().some((run) => run.project_id === project.id)) {
          return send(409, { error: 'a run is writing to this project; stop it before rewinding' });
        }
        const body = (await readJson(req)) as { changeId?: string; beforeTs?: number };
        const all = store.changes(project.id, 1000);
        let targets = all;
        if (body?.changeId) {
          const target = all.find((c) => c.id === body.changeId);
          if (!target) return send(404, { error: 'change not found' });
          targets = all.filter((c) => c.path === target.path && c.ts >= target.ts);
        } else if (body?.beforeTs != null && Number.isFinite(Number(body.beforeTs))) {
          const ts = Number(body.beforeTs);
          targets = all.filter((c) => c.ts >= ts);
        } else {
          return send(400, { error: 'changeId or beforeTs required' });
        }
        if (!targets.length) {
          return send(200, { ok: true, restored: [], deleted: [], skipped: [], errors: [] });
        }
        const result = applyRewind(projectDir(project), targets);
        // The rewind is itself a change, so it can be undone too.
        for (const entry of result.entries) {
          store.addChange(project.id, '', entry.path, entry.before, entry.after, entry.beforeExists);
        }
        store.addEvent({
          kind: 'project',
          title: `rewound ${project.title}`,
          detail: `${result.restored.length} restored, ${result.deleted.length} deleted, ${result.errors.length} failed`,
          project_id: project.id,
        });
        return send(200, {
          ok: result.ok && result.errors.length === 0,
          restored: result.restored,
          deleted: result.deleted,
          skipped: result.skipped,
          errors: result.errors,
        });
      }

      if (seg[0] === 'api' && seg[1] === 'projects' && seg[2] && seg[3] === 'commands') {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        if (req.method === 'GET') return send(200, { commands: project.commands ?? {} });
        if (req.method === 'POST') {
          const commands = commandsFor(projectDir(project));
          store.setProjectCommands(project.id, commands);
          return send(200, { commands });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'projects' && seg[2] && seg[3] === 'serve' && seg[4] === 'stop' && req.method === 'POST') {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        return send(200, { server: serve.stopServer(project.id) ?? null });
      }

      if (seg[0] === 'api' && seg[1] === 'projects' && seg[2] && seg[3] === 'serve') {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        if (req.method === 'GET') return send(200, { server: serve.getServer(project.id) ?? null });
        if (req.method === 'POST') {
          const body = (await readJson(req)) as { command?: string; port?: number; label?: string; waitMs?: number };
          try {
            const server = await serve.startServer(store, project.id, body ?? {});
            return send(200, { server, surface: store.surface() });
          } catch (err) {
            return send(400, { error: (err as Error).message });
          }
        }
        if (req.method === 'DELETE') {
          return send(200, { server: serve.stopServer(project.id) ?? null });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'servers' && req.method === 'GET') {
        return send(200, { servers: serve.listServers() });
      }

      if (seg[0] === 'api' && seg[1] === 'presets') {
        if (req.method === 'GET' && seg.length === 2) {
          return send(200, { root: store.promptRoot(), presets: store.presets(), pluginPresets: store.pluginPresets() });
        }
        if (seg[2] === 'root' && req.method === 'PUT') {
          const body = (await readJson(req)) as { root?: string };
          return send(200, { root: store.setPromptRoot(body?.root ?? '') });
        }
        if (req.method === 'POST' && seg.length === 2) {
          const body = (await readJson(req)) as { label?: string; prompt?: string };
          if (!body?.label?.trim()) return send(400, { error: 'label required' });
          return send(201, store.createPreset(body.label, body.prompt ?? ''));
        }
        if (seg[2] && req.method === 'PUT' && seg.length === 3) {
          const body = (await readJson(req)) as { label?: string; prompt?: string };
          const preset = store.updatePreset(decodeURIComponent(seg[2]), body);
          return preset ? send(200, preset) : send(404, { error: 'preset not found' });
        }
        if (seg[2] && req.method === 'DELETE' && seg.length === 3) {
          return store.deletePreset(decodeURIComponent(seg[2])) ? send(200, { ok: true }) : send(404, { error: 'preset not found' });
        }
        return send(405, { error: 'method not allowed' });
      }

      if (seg[0] === 'api' && seg[1] === 'transcribe' && req.method === 'POST') {
        const wav = await readRaw(req);
        if (!wav.length) return send(400, { error: 'empty audio' });
        try {
          const text = await transcribe(wav);
          if (text) store.addEvent({ kind: 'voice', title: `heard: ${text.slice(0, 100)}` });
          return send(200, { text });
        } catch (err) {
          return send(500, { error: (err as Error).message });
        }
      }

      if (seg[0] === 'api' && seg[1] === 'dev' && seg[2] === 'reset' && req.method === 'POST') {
        store.reset();
        store.addEvent({ kind: 'system', title: 'ledger reset' });
        return send(200, { ok: true });
      }
      if (seg[0] === 'api' && seg[1] === 'dev' && seg[2] === 'clear' && req.method === 'POST') {
        store.clearAll();
        return send(200, { ok: true });
      }

      if (seg[0] === 'api' && seg[1] === 'llm') {
        if (seg[2] === 'health' && req.method === 'GET') {
          const ok = await llmHealth();
          return send(ok ? 200 : 503, { ok });
        }
        if (seg[2] === 'test' && req.method === 'POST') {
          const t0 = Date.now();
          try {
            const sample = await chat({
              prompt: 'Reply with the single word: ready',
              numPredict: 128,
              signal: AbortSignal.timeout(45_000),
            });
            return send(200, {
              ok: true,
              model: getProvider().model,
              ms: Date.now() - t0,
              sample: sample.slice(0, 120),
            });
          } catch (err) {
            return send(502, { ok: false, error: (err as Error).message });
          }
        }
        // Fold the conversation into a brief. A long chat only grows; this is
        // the one operation that makes it smaller without losing the thread.
        if (seg[2] === 'compact' && req.method === 'POST') {
          const body = (await readJson(req)) as { messages?: ChatTurn[] };
          const messages = Array.isArray(body?.messages) ? body.messages : [];
          if (!messages.length) return send(400, { error: 'messages required' });
          const transcript = messages
            .map((m) => `${m.role === 'user' ? 'Person' : 'Agent'}: ${String(m.content ?? '').slice(0, 4000)}`)
            .join('\n\n');
          try {
            const summary = await chat({
              prompt: `${transcript}\n\n---\n\nSummarise this conversation so it can replace the transcript. Keep, in this order: what the person is building and why; every decision made and the reason; exact file paths, commands and API names that matter; what is verified versus assumed; what is still open. At most 20 short bullet points. No preamble, no closing line.`,
              system: 'You compress a working conversation into a brief that another instance of you could continue from. Facts and identifiers exactly as written; drop pleasantries and restatement.',
            });
            return send(200, { summary: String(summary ?? '').trim() });
          } catch (err) {
            return send(502, { error: (err as Error).message });
          }
        }

        if (seg[2] === 'answer' && req.method === 'POST') {
          const body = (await readJson(req)) as { id?: string; answers?: Record<string, string> };
          if (!body?.id || !body.answers) return send(400, { error: 'id and answers required' });
          const answers = Object.fromEntries(
            Object.entries(body.answers).map(([k, v]) => [k, String(v).slice(0, 2000)]),
          );
          const ok = answerQuestion(body.id, answers);
          return send(ok ? 200 : 404, { ok, error: ok ? undefined : 'no open question set' });
        }
        if (seg[2] === 'permission' && req.method === 'POST') {
          const body = (await readJson(req)) as { id?: string; decision?: string };
          if (!body?.id) return send(400, { error: 'id required' });
          const decision: Decision =
            body.decision === 'always' ? 'always' : body.decision === 'deny' ? 'deny' : 'allow';
          const ok = answerPermission(body.id, decision);
          return send(ok ? 200 : 404, { ok, error: ok ? undefined : 'no open permission request' });
        }
        if (seg[2] === 'stream' && req.method === 'POST') {
          const input = (await readJson(req)) as ChatRequest & {
            tools?: boolean;
            automode?: boolean;
            conversation?: { id?: string; title?: string };
            surface?: 'chat' | 'agent';
          };
          if (!input?.prompt && !(input?.messages && input.messages.length)) return send(400, { error: 'prompt or messages required' });
          res.writeHead(200, {
            ...CORS,
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache',
            connection: 'keep-alive',
          });
          const hb = setInterval(() => {
            try {
              res.write(': keep-alive\n\n');
            } catch {
              /* client gone */
            }
          }, 8000);
          // The Stop button aborts the fetch. Abort the model call and every
          // running tool too, so the agent does not keep working after the
          // person has said stop.
          const ac = new AbortController();
          const onClose = () => {
            if (!res.writableEnded) ac.abort();
          };
          res.on('close', onClose);
          try {
            if (input.tools) {
              for await (const ev of toolStream(store, { ...input, signal: ac.signal, interactive: true })) {
                if (ac.signal.aborted) break;
                res.write(`data: ${JSON.stringify(ev)}\n\n`);
              }
            } else {
              for await (const token of chatStream({ ...normalize(input), signal: ac.signal })) {
                if (ac.signal.aborted) break;
                res.write(`data: ${JSON.stringify({ token })}\n\n`);
              }
            }
          } catch (err) {
            if (!ac.signal.aborted) {
              try {
                res.write(`data: ${JSON.stringify({ error: (err as Error).message })}\n\n`);
              } catch {
                /* client gone */
              }
            }
          } finally {
            clearInterval(hb);
            res.off('close', onClose);
          }
          if (!res.destroyed) {
            try {
              res.write('data: [DONE]\n\n');
              res.end();
            } catch {
              /* client gone */
            }
          }
          return;
        }
        if (req.method === 'POST') {
          const input = (await readJson(req)) as ChatRequest;
          if (!input?.prompt && !(input?.messages && input.messages.length)) return send(400, { error: 'prompt or messages required' });
          const t0 = Date.now();
          try {
            const text = await chat(normalize(input));
            return send(200, { text, model: input.model ?? process.env.LLM_MODEL ?? 'gemma3:1b', ms: Date.now() - t0 });
          } catch (err) {
            return send(502, { error: (err as Error).message });
          }
        }
        return send(404, { error: 'not found' });
      }

      if (seg[0] !== 'api' || seg[1] !== 'device' || !seg[2]) {
        return send(404, { error: 'not found' });
      }

      const key = decodeURIComponent(seg[2]);
      if (req.method === 'GET' && seg.length === 3) return send(200, store.info(key));
      if (req.method === 'GET' && seg[3] === 'projects') return send(200, store.projects());
      if (req.method === 'GET' && seg[3] === 'seeds') return send(200, store.listSeeds(key));
      if (req.method === 'GET' && seg[3] === 'snapshot') return send(200, store.snapshot());
      if (req.method === 'POST' && seg[3] === 'projects') {
        const body = (await readJson(req)) as { title?: string; description?: string; dueHours?: number; bufferHours?: number };
        const description = (body?.description ?? '').trim();
        const rawTitle = (body?.title ?? '').trim();
        if (!description && !rawTitle) return send(400, { error: 'description required' });
        const title = rawTitle || (await generateTitle(description));
        const project = store.createProject(title, description, body.dueHours, body.bufferHours, key);
        return send(201, { project });
      }
      if (req.method === 'POST' && seg[3] === 'run') {
        const body = (await readJson(req)) as { todoId?: string };
        if (!body?.todoId) return send(400, { error: 'todoId required' });
        try {
          const started = runs.startRun(store, body.todoId);
          const thread = await started.done;
          if (!thread) {
            const run = runs.get(started.run.id);
            return send(500, { error: run?.error ?? 'run failed' });
          }
          return send(200, { thread, run: runs.get(started.run.id), snapshot: store.snapshot() });
        } catch (e) {
          return send(423, { error: (e as Error).message });
        }
      }
      if (req.method === 'POST' && seg[3] === 'query') {
        const body = await readJson(req);
        const seed = store.addSeed(key, body as SeedInput);
        return send(201, seed);
      }
      if (req.method === 'POST' && seg[3] === 'requests') {
        const body = (await readJson(req)) as {
          project_id?: string;
          title?: string;
          result_path?: string;
          requests?: Array<{ project_id?: string; title?: string; estimate?: number; result_path?: string }>;
        };
        const list = body.requests ?? [{ project_id: body.project_id, title: body.title, result_path: body.result_path }];
        const named = list.filter((r) => r.title && r.title.trim());
        const missing = named.find((r) => !r.result_path || !r.result_path.trim());
        if (missing) return send(400, { error: 'result_path required for every request (a file or folder path)' });
        const created = named.map((r) => store.createRequest(r.project_id ?? '', r.title!.trim(), r.estimate, r.result_path!.trim()));
        return send(201, { created });
      }
      if (req.method === 'POST' && seg[3] === 'mcp') {
        const body = (await readJson(req)) as { name?: string };
        if (!body?.name) return send(400, { error: 'name required' });
        store.consultMCP(body.name);
        return send(200, { ok: true });
      }
      return send(404, { error: 'not found' });
    } catch (err) {
      return send(400, { error: (err as Error).message });
    }
  };
}

function normalize(input: ChatRequest): ChatRequest {
  return {
    prompt: String(input.prompt ?? ''),
    model: input.model,
    numPredict: input.numPredict,
    name: input.name,
    context: input.context,
    system: input.system,
    messages: input.messages,
    thinking: input.thinking,
    think: input.think,
  };
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function readRaw(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 8_000_000) req.destroy();
      else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
