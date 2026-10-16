import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chat } from './llm';
import * as workspace from './workspace';
import * as tools from './tools';
import * as lsp from './lsp';
import { depute, roster } from './depute';
import type { Store } from './store';
import type { Thread } from '../os';

const MAX_STEPS = 6;
const DIFF_CAP = 8000;

/** A live event a run emits mid-flight (file diffs), forwarded to the stream. */
export interface EmitEvent {
  diff?: { path: string; before: string; after: string };
}

function clip(s: string): string {
  return s.length > DIFF_CAP ? `${s.slice(0, DIFF_CAP)}\n… (${s.length - DIFF_CAP} more chars)` : s;
}

interface ToolCall {
  tool?: string;
  path?: string;
  content?: string;
  cmd?: string;
  summary?: string;
  test?: string;
  line?: number;
  col?: number;
  files?: Array<{ path?: string; content?: string }>;
}

const workerSystem = `You are ptype's worker: a careful engineer who accomplishes a task by writing REAL files into a workspace and running commands.
Reply with ONE JSON object per turn and nothing else. Tools:
{"tool":"write_files","files":[{"path":"relative/path","content":"..."}]}
{"tool":"write_file","path":"relative/path","content":"..."}
{"tool":"read_file","path":"relative/path"}
{"tool":"list_dir","path":"."}
{"tool":"run","cmd":"node script.js"}
{"tool":"diagnostics","path":"src/app.ts"}
{"tool":"definition","path":"src/app.ts","line":12,"col":5}
{"tool":"references","path":"src/app.ts","line":12,"col":5}
{"tool":"symbols","path":"src/app.ts"}
{"tool":"hover","path":"src/app.ts","line":12,"col":5}
{"tool":"test","cmd":"node test.js","summary":"what was verified"}
{"tool":"finish","summary":"done","test":"node test.js"}
Path is relative to the workspace, and line/col are 1-based. diagnostics returns REAL compiler errors from the language server — after writing code, call diagnostics and fix every error before you finish. Honor the project brief above — never invent unrelated work. Prefer one write_files call that creates everything you need, then check it, then finish.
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
export async function runTodo(
  store: Store,
  todoId: string,
  opts: { model?: string; persona?: string; emit?: (ev: EmitEvent) => void } = {},
): Promise<Thread | undefined> {
  const found = store.todo(todoId);
  if (!found) return undefined;
  const { todo, project } = found;
  const dir = workspace.projectDir(project.title);
  mkdirSync(dir, { recursive: true });

  store.addEvent({ kind: 'run', title: `ran agent on “${todo.title}”`, detail: todoId, project_id: project.id, todo_id: todoId });

  // Consult the pips and depute them: builder pips build, tester pips test.
  const team = depute(store.pips(), store.presets());
  const builder = team.builder;
  if (team.deputies.length) {
    store.addAction(todoId, 'think', `deputing a pip — ${roster(team)}`);
    store.addEvent({
      kind: 'pip',
      title: `deputed ${team.deputies.length} pip${team.deputies.length === 1 ? '' : 's'} for “${todo.title}”`,
      detail: roster(team),
      project_id: project.id,
      todo_id: todoId,
    });
  }
  const model = builder?.model || opts.model;
  const projHash = project.git || project.id;
  const persona = builder ? store.renderJobPrompt(builder.job, { file: dir, hash: projHash }) : opts.persona?.trim();

  const brief = project.description?.trim();
  const who = persona ? `${persona}\n` : '';
  const goal = `${who}Task: ${todo.title}\nProject: ${project.title}${brief ? `\nProject brief (what the person actually wants): ${brief}` : ''}\nDeliver real, working files into the workspace that satisfy the brief, and verify them.`;
  // Installed plugins add their working guidance to the worker's system prompt.
  const guidance = store.pluginGuidance();
  const worker = guidance.length
    ? `${workerSystem}\n\nInstalled plugin guidance:\n${guidance.map((g) => `- ${g}`).join('\n')}`
    : workerSystem;

  const history: string[] = [];
  const written: string[] = [];
  let finished = false;
  let testCmd = '';
  let summary = '';
  let produced = 0;

  for (let step = 0; step < MAX_STEPS && !finished; step++) {
    let reply = '';
    try {
      reply = (await chat({ prompt: workerPrompt(goal, history), system: worker, numPredict: 500, model })).trim();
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
          const before = tools.readFull(dir, f.path);
          const after = f.content ?? '';
          const r = tools.writeFile(dir, f.path, after);
          if (r.ok) {
            produced++;
            written.push(f.path);
            store.addDiff(todoId, f.path, clip(before), clip(after));
            opts.emit?.({ diff: { path: f.path, before: clip(before), after: clip(after) } });
          }
          store.addAction(todoId, 'write', r.output);
        }
        history.push(`write_files -> ${produced} file(s) written`);
        break;
      }
      case 'write_file': {
        const path = call.path ?? 'file.txt';
        const before = tools.readFull(dir, path);
        const after = call.content ?? '';
        const r = tools.writeFile(dir, path, after);
        if (r.ok) {
          produced++;
          written.push(path);
          store.addDiff(todoId, path, clip(before), clip(after));
          opts.emit?.({ diff: { path, before: clip(before), after: clip(after) } });
        }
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
      case 'diagnostics': {
        const r = await lsp.diagnostics(dir, call.path ?? '');
        const head = r.output.split('\n')[0] ?? '';
        store.addAction(todoId, 'test', `diagnostics ${call.path} → ${head}`);
        history.push(`diagnostics ${call.path} ->\n${r.output.slice(0, 1200)}`);
        break;
      }
      case 'definition': {
        const r = await lsp.definition(dir, call.path ?? '', call.line, call.col);
        store.addAction(todoId, 'search', `definition ${call.path}:${call.line ?? 1}:${call.col ?? 1}`);
        history.push(`definition ${call.path}:${call.line ?? 1}:${call.col ?? 1} ->\n${r.output.slice(0, 800)}`);
        break;
      }
      case 'references': {
        const r = await lsp.references(dir, call.path ?? '', call.line, call.col);
        store.addAction(todoId, 'search', `references ${call.path}:${call.line ?? 1}:${call.col ?? 1}`);
        history.push(`references ${call.path}:${call.line ?? 1}:${call.col ?? 1} ->\n${r.output.slice(0, 800)}`);
        break;
      }
      case 'symbols': {
        const r = await lsp.symbols(dir, call.path ?? '');
        store.addAction(todoId, 'search', `symbols ${call.path}`);
        history.push(`symbols ${call.path} ->\n${r.output.slice(0, 800)}`);
        break;
      }
      case 'hover': {
        const r = await lsp.hover(dir, call.path ?? '', call.line, call.col);
        store.addAction(todoId, 'search', `hover ${call.path}:${call.line ?? 1}:${call.col ?? 1}`);
        history.push(`hover ${call.path}:${call.line ?? 1}:${call.col ?? 1} ->\n${r.output.slice(0, 800)}`);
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
  // The language server gets the last word: real compiler errors flag the work.
  if (written.length) {
    const d = await lsp.workspaceDiagnostics(dir, written);
    if (d.ran) {
      store.addAction(todoId, 'test', `lsp: ${d.errors} error(s), ${d.warnings} warning(s) across ${d.files} file(s)`);
      if (d.errors > 0) {
        pass = false;
        detail = `${d.errors} language-server error(s)`;
      }
    }
  }

  // The tester pip gets the verdict: its model reviews the work on top of the gate.
  if (team.tester) {
    const testerSystem = store.renderJobPrompt(team.tester.job, { file: dir, hash: projHash });
    const review = await reviewWork(dir, written, { name: team.tester.name, model: team.tester.model, system: testerSystem }, { task: todo.title, testCmd, passed: pass });
    store.addAction(todoId, 'test', `${team.tester.name} (tester) → ${review.pass ? 'pass' : 'fail'}${review.note ? `: ${review.note}` : ''}`);
    store.addEvent({
      kind: 'pip',
      title: `${team.tester.name} tested “${todo.title}” → ${review.pass ? 'pass' : 'fail'}`,
      detail: review.note || undefined,
      project_id: project.id,
      todo_id: todoId,
    });
    if (!review.pass) {
      pass = false;
      detail = review.note || `the ${team.tester.name} pip flagged it`;
    }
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

/** The tester pip's review: its own model judges the work the builder produced. */
async function reviewWork(
  dir: string,
  files: string[],
  tester: { name: string; model: string; system: string },
  ctx: { task: string; testCmd: string; passed: boolean },
): Promise<{ pass: boolean; note: string }> {
  let sample = '';
  for (const f of files.slice(0, 5)) {
    try {
      sample += `--- ${f} ---\n${readFileSync(join(dir, f), 'utf8').slice(0, 1200)}\n`;
    } catch {
      /* missing file — skip */
    }
  }
  try {
    const text = await chat({
      model: tester.model || undefined,
      system: `${tester.system}\n\nReply with PASS or FAIL on the first line, then one short sentence.`,
      prompt: `Task: ${ctx.task}\nCommand: ${ctx.testCmd ? `${ctx.testCmd} → exit ${ctx.passed ? 0 : 'non-zero'}` : '(none)'}\nFiles:\n${sample.slice(0, 5000) || '(none produced)'}`,
      numPredict: 80,
    });
    const pass = /^\s*pass\b/i.test(text);
    const note = text.replace(/^\s*(pass|fail)\b[:\-\s]*/i, '').split('\n')[0].trim().slice(0, 140);
    return { pass, note };
  } catch {
    return { pass: true, note: 'tester pip offline — left the gate as it was' };
  }
}
