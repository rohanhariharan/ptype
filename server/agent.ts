import { mkdirSync } from 'node:fs';
import { chat } from './llm';
import * as workspace from './workspace';
import * as tools from './tools';
import type { Store } from './store';
import type { Thread } from '../os';

const MAX_STEPS = 4;

interface ToolCall {
  tool?: string;
  path?: string;
  content?: string;
  cmd?: string;
  summary?: string;
  test?: string;
  files?: Array<{ path?: string; content?: string }>;
}

const workerSystem = `You are ptype's worker: a careful engineer who accomplishes a task by writing REAL files into a workspace and running commands.
Reply with ONE JSON object per turn and nothing else. Tools:
{"tool":"write_files","files":[{"path":"relative/path","content":"..."}]}
{"tool":"write_file","path":"relative/path","content":"..."}
{"tool":"read_file","path":"relative/path"}
{"tool":"list_dir","path":"."}
{"tool":"run","cmd":"node script.js"}
{"tool":"test","cmd":"node test.js","summary":"what was verified"}
{"tool":"finish","summary":"done","test":"node test.js"}
Path is relative to the workspace. Honor the project brief above — never invent unrelated work. Prefer one write_files call that creates everything you need, then run a check, then finish.
Allowed commands: node, python3, ls, cat, grep, wc, echo, mkdir, git, head, tail. No network.`;

function workerPrompt(goal: string, history: string[]): string {
  return `${goal}\n\nHistory so far:\n${history.slice(-8).join('\n') || '(nothing yet)'}\n\nReply with the next JSON tool call.`;
}

/** Extract the first JSON object that names a tool. */
export function extractToolCall(text: string): ToolCall | null {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          try {
            const obj = JSON.parse(text.slice(i, j + 1)) as ToolCall;
            if (obj && typeof obj.tool === 'string') return obj;
          } catch {
            /* not this one */
          }
          break;
        }
      }
    }
  }
  return null;
}

/** The genuine prose around a tool call (the JSON is stripped out). */
export function prose(text: string): string {
  // Drop every balanced {...} object (the model may inline tool JSON in prose).
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === '{') {
      let depth = 0;
      let inStr = false;
      let esc = false;
      let j = i;
      for (; j < text.length; j++) {
        const c = text[j];
        if (inStr) {
          if (esc) esc = false;
          else if (c === '\\') esc = true;
          else if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') inStr = true;
        else if (c === '{') depth++;
        else if (c === '}') {
          depth--;
          if (depth === 0) {
            j++;
            break;
          }
        }
      }
      i = j;
    } else {
      out += text[i];
      i++;
    }
  }
  return out
    .replace(/```[a-z]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Run one task end to end with real tools. The model decides what to do; we
 * execute in the workspace and gate Done behind a real tester.
 */
export async function runTodo(store: Store, todoId: string): Promise<Thread | undefined> {
  const found = store.todo(todoId);
  if (!found) return undefined;
  const { todo, project } = found;
  const dir = workspace.projectDir(project.title);
  mkdirSync(dir, { recursive: true });

  store.addEvent({ kind: 'run', title: `ran agent on “${todo.title}”`, detail: todoId, project_id: project.id, todo_id: todoId });

  const brief = project.description?.trim();
  const goal = `Task: ${todo.title}\nProject: ${project.title}${brief ? `\nProject brief (what the person actually wants): ${brief}` : ''}\nDeliver real, working files into the workspace that satisfy the brief, and verify them.`;
  const history: string[] = [];
  let finished = false;
  let testCmd = '';
  let summary = '';
  let produced = 0;

  for (let step = 0; step < MAX_STEPS && !finished; step++) {
    let reply = '';
    try {
      reply = (await chat({ prompt: workerPrompt(goal, history), system: workerSystem, numPredict: 500 })).trim();
    } catch {
      /* offline */
    }
    const call = extractToolCall(reply);
    if (!call) {
      if (prose(reply)) store.addAction(todoId, 'think', prose(reply));
      history.push('Your reply had no JSON tool call. Reply with exactly one JSON object.');
      continue;
    }
    if (prose(reply)) store.addAction(todoId, 'think', prose(reply));

    switch (call.tool) {
      case 'write_files': {
        for (const f of call.files ?? []) {
          if (!f.path) continue;
          const r = tools.writeFile(dir, f.path, f.content ?? '');
          if (r.ok) produced++;
          store.addAction(todoId, 'write', r.output);
        }
        history.push(`write_files -> ${produced} file(s) written`);
        break;
      }
      case 'write_file': {
        const r = tools.writeFile(dir, call.path ?? 'file.txt', call.content ?? '');
        if (r.ok) produced++;
        store.addAction(todoId, 'write', r.output);
        history.push(`write_file ${call.path} -> ${r.ok ? 'ok' : r.output}`);
        break;
      }
      case 'read_file': {
        const r = tools.readFile(dir, call.path ?? '');
        store.addAction(todoId, 'read', `read ${call.path}`);
        history.push(`read_file ${call.path} ->\n${r.output.slice(0, 800)}`);
        break;
      }
      case 'list_dir': {
        const r = tools.listDir(dir, call.path ?? '.');
        store.addAction(todoId, 'shell', `listed ${call.path ?? '.'} (${r.output.split('\n').filter(Boolean).length} entries)`);
        history.push(`list_dir ->\n${r.output.slice(0, 600)}`);
        break;
      }
      case 'run': {
        const r = tools.run(dir, call.cmd ?? '');
        store.addAction(todoId, 'shell', `$ ${call.cmd} → ${r.ok ? 'ok' : 'error'}`);
        history.push(`run \`${call.cmd}\` ->\n${r.output.slice(0, 1000)}`);
        break;
      }
      case 'test': {
        const r = tools.run(dir, call.cmd ?? '');
        testCmd = call.cmd ?? '';
        store.addAction(todoId, 'test', `tested: ${call.cmd} → ${r.ok ? 'pass' : 'fail'}`);
        if (r.ok) {
          finished = true;
          summary = call.summary ?? 'tests passed';
        } else {
          history.push(`test FAILED: ${r.output.slice(0, 500)}`);
        }
        break;
      }
      case 'finish': {
        finished = true;
        summary = call.summary ?? 'done';
        if (call.test) testCmd = call.test;
        break;
      }
      default:
        history.push(`unknown tool: ${call.tool}`);
    }
  }

  // Tester: run the produced test if there is one, else require real files.
  let pass = false;
  let detail = '';
  if (testCmd) {
    const r = tools.run(dir, testCmd);
    pass = r.ok;
    detail = r.ok ? 'test passed' : `test failed: ${r.output.slice(0, 120)}`;
  } else {
    const n = tools.fileCount(dir) || produced;
    pass = n > 0;
    detail = `${n} file(s) in workspace`;
  }
  store.addAction(todoId, 'test', `tester → ${pass ? 'pass' : 'fail'} (${detail})`);
  store.addMessage(todoId, 'agent', `${summary || 'Worked the task.'} The tester ${pass ? 'passed it' : 'flagged it'} (${detail}).`);

  if (pass) store.setTodoState(todoId, 'done', 'tester');
  store.addEvent({ kind: pass ? 'done' : 'flag', title: `tester ${pass ? 'passed' : 'flagged'} “${todo.title}”`, project_id: project.id, todo_id: todoId });

  const hash = workspace.gitCommit(dir, `${todo.id}: ${todo.title} (${pass ? 'tester pass' : 'flagged'})`);
  if (hash) {
    store.setProjectGit(project.id, hash);
    store.addAction(todoId, 'write', `committed ${hash} to ${dir}`);
    store.addEvent({ kind: 'commit', title: `committed ${hash}`, detail: dir, project_id: project.id, todo_id: todoId });
  }
  store.bumpContext(todoId, 420);

  return store.thread(todoId);
}
