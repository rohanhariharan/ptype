import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Store } from './store';
import type { SeedInput } from './store';
import { chat, chatStream, llmHealth, getProvider, setProvider, listModels, recommendedModels, contextLength, generateTitle, isConfigured, type ChatRequest } from './llm';
import { runTodo } from './agent';
import { toolStream } from './actions';
import { rootDir, projectDir, tree, reveal, openFile } from './workspace';
import { handleMcp, endSession } from './mcp';
import { addServer as addMcpServer, listServers as listMcpServers, removeServer as removeMcpServer, setEnabled as setMcpEnabled, reload as reloadMcp } from './mcpClient';
import { listAgents as listMeshAgents, listRunning as listMeshRunning, launch as launchMeshAgent, stopAll as stopMeshAgents } from './mesh';
import { buildTable, cursorOf } from './table';
import * as lsp from './lsp';
import { transcribe } from './stt';
import { CATALOG, catalogEntry } from './plugins';
import * as auth from './auth';
import * as jobs from './jobs';
import { bus } from './bus';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, mcp-session-id',
  'access-control-expose-headers': 'mcp-session-id',
};

/**
 * The device API:
 *   GET  /api/health
 *   GET  /api/device/:key
 *   GET  /api/device/:key/projects
 *   GET  /api/device/:key/seeds
 *   POST /api/device/:key/query   { kind, content, project_id?, tags? }
 */
export function createHandler(store: Store) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      res.end();
      return;
    }

    const send = (status: number, body: unknown) => {
      res.writeHead(status, { ...CORS, 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    const url = new URL(req.url ?? '/', 'http://localhost');
    const seg = url.pathname.split('/').filter(Boolean);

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

    // Tachyon launcher — start a real agent process that joins the mesh.
    if (seg[0] === 'api' && seg[1] === 'mesh') {
      if (req.method === 'GET' && seg.length === 2) {
        return send(200, { agents: listMeshAgents(), running: listMeshRunning() });
      }
      if (req.method === 'POST' && seg[2] === 'launch') {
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
          const body = (await readJson(req)) as { kind?: string; baseUrl?: string; model?: string; apiKey?: string };
          const next = setProvider({ kind: body.kind as never, url: body.baseUrl, model: body.model, apiKey: body.apiKey });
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
      if (seg[0] === 'api' && seg[1] === 'models' && req.method === 'GET') {
        return send(200, {
          models: await listModels(),
          recommended: recommendedModels(),
          provider: getProvider(),
          configured: isConfigured(),
          contextLength: await contextLength(),
        });
      }

      if (seg[0] === 'api' && seg[1] === 'lsp') {
        if (req.method === 'GET') return send(200, { servers: lsp.availableServers(), workspace: rootDir() });
        if (req.method === 'POST') {
          const body = (await readJson(req)) as { op?: string; path?: string; line?: number; col?: number; project_id?: string };
          if (!body?.path) return send(400, { error: 'path required' });
          const project = body.project_id ? store.project(body.project_id) : undefined;
          const dir = project ? projectDir(project.title) : rootDir();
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

      if (seg[0] === 'api' && seg[1] === 'pips') {
        if (req.method === 'GET' && seg.length === 2) return send(200, store.pips());
        if (req.method === 'POST' && seg.length === 2) {
          const body = (await readJson(req)) as { name?: string; color?: string; model?: string; job?: string; project_id?: string };
          try {
            return send(201, store.createPip(body));
          } catch (err) {
            return send(409, { error: (err as Error).message });
          }
        }
        const id = seg[2] ? decodeURIComponent(seg[2]) : '';
        if (id && req.method === 'PUT' && seg.length === 3) {
          const body = (await readJson(req)) as { name?: string; color?: string; model?: string; job?: string; project_id?: string | null };
          const pip = store.updatePip(id, body);
          return pip ? send(200, pip) : send(404, { error: 'pip not found' });
        }
        if (id && req.method === 'DELETE' && seg.length === 3) {
          return store.deletePip(id) ? send(200, { ok: true }) : send(404, { error: 'pip not found' });
        }
        if (id && req.method === 'POST' && seg[3] === 'run') {
          const pip = store.pip(id);
          if (!pip) return send(404, { error: 'pip not found' });
          const next = store
            .projects()
            .filter((p) => !pip.project_id || p.id === pip.project_id)
            .flatMap((p) => p.todos.filter((t) => t.state !== 'done').map((t) => ({ t, p })))[0];
          if (!next) return send(409, { error: `${pip.name} has nothing to do` });
          store.addEvent({ kind: 'pip', title: `${pip.name} started “${next.t.title}”`, detail: pip.model || 'default model', project_id: next.p.id, todo_id: next.t.id });
          const persona = pip.job ? `${pip.name} — ${pip.job}` : `${pip.name}, a ptype worker.`;
          const thread = await runTodo(store, next.t.id, { model: pip.model || undefined, persona });
          return send(200, { pip, thread, snapshot: store.snapshot() });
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

      // A run in full: the conversation, its actions and every file it wrote.
      if (seg[0] === 'api' && seg[1] === 'threads' && seg[2] && req.method === 'GET') {
        const todoId = decodeURIComponent(seg[2]);
        const thread = store.thread(todoId);
        if (!thread) return send(404, { error: 'thread not found' });
        return send(200, { thread, diffs: store.diffs(todoId) });
      }

      // The real workspace the agent wrote into: browse it, reveal it in Finder.
      if (seg[0] === 'api' && seg[1] === 'workspace' && seg[2]) {
        const project = store.project(decodeURIComponent(seg[2]));
        if (!project) return send(404, { error: 'project not found' });
        const dir = projectDir(project.title);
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
        if (seg[2] === 'stream' && req.method === 'POST') {
          const input = (await readJson(req)) as ChatRequest & { tools?: boolean; automode?: boolean };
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
          try {
            if (input.tools) {
              for await (const ev of toolStream(store, input)) {
                res.write(`data: ${JSON.stringify(ev)}\n\n`);
              }
            } else {
              for await (const token of chatStream(normalize(input))) {
                res.write(`data: ${JSON.stringify({ token })}\n\n`);
              }
            }
          } catch (err) {
            res.write(`data: ${JSON.stringify({ error: (err as Error).message })}\n\n`);
          } finally {
            clearInterval(hb);
          }
          res.write('data: [DONE]\n\n');
          res.end();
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
        const thread = await runTodo(store, body.todoId);
        if (!thread) return send(404, { error: 'task not found' });
        return send(200, { thread, snapshot: store.snapshot() });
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
          requests?: Array<{ project_id?: string; title?: string; estimate?: number }>;
        };
        const list = body.requests ?? [{ project_id: body.project_id, title: body.title }];
        const created = list
          .filter((r) => r.title && r.title.trim())
          .map((r) => store.createRequest(r.project_id ?? '', r.title!.trim(), r.estimate));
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
