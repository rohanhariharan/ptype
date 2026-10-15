import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Store } from './store';
import type { SeedInput } from './store';
import { chat, chatStream, llmHealth, getProvider, setProvider, listModels, recommendedModels, contextLength, generateTitle, type ChatRequest } from './llm';
import { runTodo } from './agent';
import { toolStream } from './actions';
import { rootDir, projectDir } from './workspace';
import { handleMcp } from './mcp';
import * as lsp from './lsp';
import { transcribe } from './stt';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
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
      if (req.method !== 'POST') {
        return send(200, { name: 'ptype', transport: 'json-rpc-2.0 over http', tool: 'POST /mcp' });
      }
      const body = await readJson(req);
      const resp = await handleMcp(store, body as never);
      if (resp === null) {
        res.writeHead(202, CORS);
        res.end();
        return;
      }
      return send(200, resp);
    }

    try {
      if (seg[0] === 'api' && seg[1] === 'health' && req.method === 'GET') {
        return send(200, { ok: true });
      }

      if (seg[0] === 'api' && seg[1] === 'config') {
        const host = req.headers.host ?? 'localhost:8787';
        if (req.method === 'GET') {
          return send(200, { ...getProvider(), workspace: rootDir(), mcp: `http://${host}/mcp`, contextLength: await contextLength() });
        }
        if (req.method === 'POST') {
          const body = (await readJson(req)) as { kind?: string; baseUrl?: string; model?: string; apiKey?: string };
          const next = setProvider({ kind: body.kind as never, url: body.baseUrl, model: body.model, apiKey: body.apiKey });
          store.addEvent({ kind: 'provider', title: `provider → ${next.kind}:${next.model}`, detail: next.url });
          return send(200, { ...next, workspace: rootDir(), mcp: `http://${host}/mcp`, contextLength: await contextLength() });
        }
      }
      if (seg[0] === 'api' && seg[1] === 'models' && req.method === 'GET') {
        return send(200, { models: await listModels(), recommended: recommendedModels(), provider: getProvider(), contextLength: await contextLength() });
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
