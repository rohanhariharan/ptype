import { chat } from './model.mjs';
import { clip, systemPrompt, walk } from './tools.mjs';

/**
 * The agent loop. It is intentionally the same for every cell:
 *
 *   model -> tool calls -> results -> model -> ... -> a reply with no tool call
 *
 * The only treatment is the list of tools and the system prompt handed in. The
 * guard against an identical call repeated forever, the step cap, and the
 * 6 KB tool-result cap are constants, so a difference between cells is the
 * surface rather than the harness.
 */

const RESULT_CAP = 6000;

/** A cheap fingerprint of the workspace's files. Two identical calls are only
 *  a repeat when nothing changed between them: re-reading a file you just
 *  edited is a legitimate step, not a loop. */
function stateKey(root) {
  try {
    return walk(root, 500)
      .map((file) => `${file.path}:${file.bytes}:${file.mtime}`)
      .join('|');
  } catch {
    return '';
  }
}

function argsPreview(args) {
  try {
    const text = JSON.stringify(args ?? {});
    return text.length > 300 ? `${text.slice(0, 300)}…` : text;
  } catch {
    return '(unprintable arguments)';
  }
}

function missingArgs(tool, args) {
  const required = Array.isArray(tool.schema?.required) ? tool.schema.required : [];
  return required.filter((key) => args?.[key] === undefined || args?.[key] === null || args?.[key] === '');
}

export async function runAgent({
  engine,
  cell,
  task,
  root,
  tools,
  maxSteps = 400,
  temperature = 0,
  answers = {},
  signal,
  depth = 0,
  onEvent,
}) {
  const messages = [
    { role: 'system', content: systemPrompt(cell) },
    { role: 'user', content: task },
  ];
  const usage = { prompt: 0, completion: 0, calls: 0 };
  const delegated = { prompt: 0, completion: 0, calls: 0 };
  const events = [];
  const questions = [];
  const processes = new Map();
  const agents = new Map();
  const seen = new Map();
  let wrongTool = 0;
  let malformed = 0;
  let toolErrors = 0;
  let repeats = 0;
  let steps = 0;
  let text = '';
  let stopReason = 'reply';
  let jsonNudged = false;
  let state = stateKey(root);
  let version = 0;
  const started = Date.now();

  // A child agent gets the same surface, minus delegation itself: one level of
  // recursion, so a `delegate` cannot become an unbounded tree.
  const childTools = depth >= 1 ? tools.filter((tool) => tool.name !== 'delegate' && tool.name !== 'wait_agents') : tools;

  const ctx = { answers, processes, questions, root };

  for (let step = 0; step < maxSteps; step++) {
    if (signal?.aborted) {
      stopReason = 'aborted';
      break;
    }
    const reply = await chat(engine, messages, tools, { temperature, signal });
    usage.prompt += reply.usage.prompt;
    usage.completion += reply.usage.completion;
    usage.calls += 1;
    text = reply.text || text;

    if (!reply.toolCalls.length) {
      // A weak model sometimes prints a tool object as prose instead of calling
      // the tool. One repair attempt, identical in every cell, then it is a
      // failure like any other.
      const looksLikeTool = /\{\s*"(?:name|tool)"\s*:/.test(reply.text || '');
      if (looksLikeTool && !jsonNudged) {
        jsonNudged = true;
        malformed += 1;
        messages.push({ role: 'assistant', content: reply.text || '' });
        messages.push({
          role: 'user',
          content: 'That was a tool object printed as prose; it did not run. Call the tool through the native tool interface instead, with no JSON in your message.',
        });
        continue;
      }
      stopReason = reply.text ? 'reply' : 'empty';
      break;
    }
    messages.push({ role: 'assistant', content: reply.text || '', toolCalls: reply.toolCalls });

    let stop = false;
    for (const call of reply.toolCalls) {
      if (steps >= maxSteps) {
        stopReason = 'step-cap';
        stop = true;
        break;
      }
      steps += 1;
      const startedCall = Date.now();
      const record = { step, name: call.name, args: argsPreview(call.args), ok: false, ms: 0 };
      let result = '';
      let ok = false;

      const tool = tools.find((candidate) => candidate.name === call.name);
      if (call.parseError) {
        malformed += 1;
        result = `the arguments were not valid JSON (${call.parseError}). Send one valid JSON object.`;
      } else if (!tool) {
        wrongTool += 1;
        result = `unknown tool ${call.name}. Available tools: ${tools.map((t) => t.name).join(', ')}.`;
      } else {
        const missing = missingArgs(tool, call.args);
        if (missing.length) {
          malformed += 1;
          result = `${call.name} is missing required argument${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`;
        } else if (call.name === 'finish') {
          ok = true;
          result = String(call.args.summary ?? 'finished');
          stopReason = 'finish';
          stop = true;
        } else if (call.name === 'delegate') {
          const child = runAgent({
            engine,
            cell,
            task: String(call.args.task ?? ''),
            root,
            tools: childTools,
            maxSteps,
            temperature,
            answers,
            signal,
            depth: depth + 1,
          });
          const id = `agent-${agents.size + 1}`;
          agents.set(id, child);
          ok = true;
          result = `started ${id}: ${String(call.args.task ?? '').slice(0, 200)}\nCall wait_agents when you need its result.`;
          child.then((r) => {
            delegated.prompt += r.usage.prompt;
            delegated.completion += r.usage.completion;
            delegated.calls += r.usage.calls;
          });
        } else if (call.name === 'wait_agents') {
          const ids = Array.isArray(call.args.agent_ids) && call.args.agent_ids.length ? call.args.agent_ids : [...agents.keys()];
          const settled = await Promise.all(ids.map((id) => agents.get(id)).filter(Boolean));
          ok = true;
          result = settled.length
            ? settled.map((r, i) => `${ids[i]}: ${r.stopReason} — ${clip(r.text, 1200)}`).join('\n\n')
            : 'no agents are running';
        } else {
          const signature = `${version}:${call.name}:${JSON.stringify(call.args)}`;
          const count = (seen.get(signature) ?? 0) + 1;
          seen.set(signature, count);
          if (count >= 2) {
            repeats += 1;
            result = `already called ${call.name} with these exact arguments. Change the call or take a different step.`;
            if (count >= 3) {
              stopReason = 'repeat';
              stop = true;
            }
          } else {
            try {
              const returned = await tool.run(root, call.args ?? {}, ctx);
              if (returned && typeof returned === 'object' && 'output' in returned) {
                ok = returned.ok !== false;
                result = String(returned.output ?? '');
                if (!ok) toolErrors += 1;
              } else {
                ok = true;
                result = String(returned ?? '');
              }

            } catch (err) {
              toolErrors += 1;
              result = `${call.name} failed: ${err.message}`;
            }
          }
        }
      }

      const nextState = stateKey(root);
      if (nextState !== state) {
        state = nextState;
        version += 1;
      }
      record.ok = ok;
      record.ms = Date.now() - startedCall;
      record.result = clip(String(result ?? ''), 1200);
      events.push(record);
      onEvent?.(record);
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        name: call.name,
        content: clip(String(result ?? ''), RESULT_CAP),
      });
      if (stop) break;
    }
    if (stop) break;
  }
  if (stopReason === 'reply' && steps >= maxSteps) stopReason = 'step-cap';

  return {
    text,
    steps,
    usage: {
      prompt: usage.prompt + delegated.prompt,
      completion: usage.completion + delegated.completion,
      calls: usage.calls + delegated.calls,
    },
    own: usage,
    delegated,
    wrongTool,
    malformed,
    toolErrors,
    repeats,
    questions,
    stopReason,
    events,
    ms: Date.now() - started,
  };
}
