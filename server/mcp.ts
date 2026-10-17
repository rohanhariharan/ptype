import { chat, getProvider, generateTitle } from './llm';
import { runTodo } from './agent';
import { projectDir } from './workspace';
import * as lsp from './lsp';
import type { Store } from './store';

/**
 * ptype exposed as an MCP server (JSON-RPC 2.0 over HTTP). Agents — opencode,
 * Claude Code, Codex — can list projects, file requests, run tasks and read the
 * timeline through one endpoint: POST /mcp
 */
const TOOLS = [
  {
    name: 'list_projects',
    description: "List ptype projects with their brief, progress, health and git hash.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'List projects', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'create_project',
    description: 'Create a project from a plain description. ptype generates the title and returns the project id.',
    inputSchema: {
      type: 'object',
      properties: { description: { type: 'string', description: 'What the project is about.' } },
      required: ['description'],
    },
    annotations: { title: 'Create project', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'list_requests',
    description: 'List pending requests (unfinished tasks) across all projects.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'List requests', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'create_request',
    description: 'Create a new request (task) in a project. Returns the new task id.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'The concrete piece of work.' },
        project_id: { type: 'string', description: 'Target project id (optional; defaults to the first project).' },
      },
      required: ['title'],
    },
    annotations: { title: 'Create request', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'run_task',
    description: 'Run the ptype agent on a task; it writes real files into the project workspace and reports back.',
    inputSchema: { type: 'object', properties: { todo_id: { type: 'string' } }, required: ['todo_id'] },
    annotations: { title: 'Run task', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'timeline',
    description: 'Recent changes (seeds, agent runs, commits) newest last.',
    inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
    annotations: { title: 'Timeline', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'ask',
    description: 'Ask the ptype model a question grounded in the current projects.',
    inputSchema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] },
    annotations: { title: 'Ask ptype', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: 'diagnostics',
    description: 'Run the language server on a file in a project workspace and return real compiler errors and warnings.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the project workspace.' },
        project_id: { type: 'string', description: 'Project id (optional; defaults to the first project).' },
      },
      required: ['path'],
    },
    annotations: { title: 'Diagnostics', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'get_provider',
    description: 'The active model provider (kind, url, model).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Get provider', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

interface RpcRequest {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string };
}

function result(id: RpcRequest['id'], value: unknown) {
  return { jsonrpc: '2.0', id: id ?? null, result: value };
}
function error(id: RpcRequest['id'], code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}
function text(value: string) {
  return { content: [{ type: 'text', text: value }] };
}

async function callTool(store: Store, name: string | undefined, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'list_projects': {
      return store
        .projects()
        .map((p) => {
          const done = p.todos.filter((t) => t.state === 'done').length;
          const overdue = p.todos.filter((t) => t.state === 'overdue').length;
          const brief = p.description ? ` — ${p.description.replace(/\s+/g, ' ').slice(0, 120)}` : '';
          return `${p.id}: ${p.title}${brief} (${done}/${p.todos.length} done, ${overdue} overdue${p.git ? `, git ${p.git}` : ''})`;
        })
        .join('\n') || 'no projects';
    }
    case 'create_project': {
      const description = String(args.description ?? '').trim();
      if (!description) return 'description required';
      const title = await generateTitle(description);
      const p = store.createProject(title, description);
      return `created ${p.id}: ${p.title}`;
    }
    case 'list_requests': {
      const rows = store
        .projects()
        .flatMap((p) => p.todos.filter((t) => t.state !== 'done').map((t) => `${t.id} [${t.state}] ${t.title} (${p.id})`));
      return rows.join('\n') || 'nothing pending';
    }
    case 'create_request': {
      const title = String(args.title ?? '').trim();
      if (!title) return 'title required';
      const t = store.createRequest(String(args.project_id ?? ''), title);
      return `created ${t.id}: ${t.title}`;
    }
    case 'run_task': {
      const id = String(args.todo_id ?? '');
      const thread = await runTodo(store, id);
      if (!thread) return `task ${id} not found`;
      const last = thread.messages[thread.messages.length - 1];
      return `${thread.title}: ${last?.text ?? 'done'}`;
    }
    case 'timeline': {
      const limit = Number(args.limit ?? 15);
      return store
        .listEvents()
        .slice(-limit)
        .map((e) => `${new Date(e.ts).toISOString().slice(11, 19)} ${e.kind} ${e.title}`)
        .join('\n') || 'no events';
    }
    case 'ask': {
      const q = String(args.question ?? '').trim();
      if (!q) return 'question required';
      const state = store
        .projects()
        .map((p) => {
          const done = p.todos.filter((t) => t.state === 'done').length;
          return `- ${p.title} (${p.id}): ${done}/${p.todos.length} done`;
        })
        .join('\n');
      return await chat({ prompt: `Projects:\n${state}\n\nQuestion: ${q}`, system: 'You are ptype. Answer concisely in one or two sentences.', numPredict: 300 });
    }
    case 'diagnostics': {
      const path = String(args.path ?? '').trim();
      if (!path) return 'path required';
      const ref = args.project_id ? String(args.project_id) : undefined;
      const project = store.resolveProject(ref);
      if (!project) {
        const all = store.projects();
        return ref
          ? `no project matches “${ref}” — use one of: ${all.map((p) => `${p.id} (${p.title})`).join(', ')}`
          : 'project_id required';
      }
      const r = await lsp.diagnostics(projectDir(project.title), path);
      return r.output;
    }
    case 'get_provider': {
      const p = getProvider();
      return `${p.kind} · ${p.model} · ${p.url}`;
    }
    default:
      throw new Error(`unknown tool: ${name}`);
  }
}

/** Handle one JSON-RPC message. Returns null for notifications. */
export async function handleMcp(store: Store, body: RpcRequest): Promise<unknown | null> {
  if (!body || body.jsonrpc !== '2.0') return error(body?.id, -32600, 'invalid request');

  switch (body.method) {
    case 'initialize':
      return result(body.id, {
        protocolVersion: body.params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'ptype', version: '1.0.0' },
      });
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return null;
    case 'ping':
      return result(body.id, {});
    case 'tools/list':
      return result(body.id, { tools: TOOLS });
    case 'tools/call': {
      try {
        const out = await callTool(store, body.params?.name, body.params?.arguments ?? {});
        return result(body.id, text(out));
      } catch (err) {
        return result(body.id, { content: [{ type: 'text', text: `error: ${(err as Error).message}` }], isError: true });
      }
    }
    default:
      return error(body.id, -32601, `method not found: ${body.method}`);
  }
}
