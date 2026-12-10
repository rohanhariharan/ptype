#!/usr/bin/env node
/**
 * The tool surface is defined in one place (server/toolSchema.ts) and consumed
 * in three others (the chat loop, the worker, the text contract). Nothing in
 * the type system connects them, and the last drift this way cost the agent a
 * tool it was told to call. This checks the connections:
 *
 *   - every name a surface offers has a dispatch case in the loop that gets it
 *   - merged tools (find, fetch) resolve to names that do
 *   - the text contract in prompt.ts names exactly the talk surface
 *   - every nested object closes (additionalProperties: false)
 *
 * Run: npm run tools:check
 */
import { readFileSync } from 'node:fs';
import { nativeTools, normalizeCall } from '../server/toolSchema.ts';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const cases = (file) => new Set([...read(file).matchAll(/case '([a-z_]+)':/g)].map((m) => m[1]));

/** Which loop dispatches a surface. Research runs through the chat loop. */
const DISPATCH = {
  talk: cases('../server/actions.ts'),
  research: cases('../server/actions.ts'),
  worker: cases('../server/agent.ts'),
};

/** Calls that stand in for another tool, keyed by the name the model says. */
const ALIASES = {
  find: [{ pattern: 'x' }, { glob: '**/*' }],
  fetch: [{ url: 'https://example.com' }, { query: 'x' }],
};

const problems = [];
let offered = 0;

for (const kind of ['talk', 'worker', 'research']) {
  const list = nativeTools(kind);
  const dispatched = DISPATCH[kind];
  const chars = JSON.stringify(list).length;
  console.log(`${kind}: ${list.length} tools, ${chars} chars, ~${Math.round(chars / 4)} tokens`);
  offered += list.length;

  for (const tool of list) {
    const name = tool.function.name;
    for (const args of ALIASES[name] ?? [{}]) {
      const call = normalizeCall({ tool: name, ...args });
      const lands = call?.tool ?? name;
      if (!dispatched.has(lands)) problems.push(`${kind}: ${name} ${JSON.stringify(args)} -> ${lands} has no dispatch case`);
    }
    const params = tool.function.parameters;
    const walk = (value, at) => {
      if (!value || typeof value !== 'object') return;
      if (value.type === 'object' && value.additionalProperties !== false) problems.push(`${kind}: ${name}${at} is an open object`);
      for (const [key, child] of Object.entries(value.properties ?? {})) walk(child, `${at}.${key}`);
      if (value.items) walk(value.items, `${at}[]`);
    };
    walk(params, '');
  }
}

/** The prose contract and the schema have to agree, or a model on the text
 *  path cannot call what the schema promised. */
const contract = read('../server/prompt.ts');
const documented = new Set([...contract.matchAll(/\{"tool":"([a-z_]+)"/g)].map((m) => m[1]));
const talk = nativeTools('talk').map((t) => t.function.name);
for (const name of talk) if (!documented.has(name)) problems.push(`contract: ${name} is offered but never documented`);
for (const name of documented) if (!talk.includes(name)) problems.push(`contract: ${name} is documented but not offered`);

const workerContract = read('../server/agent.ts');
for (const tool of nativeTools('worker')) {
  const name = tool.function.name;
  if (!workerContract.includes(`"tool":"${name}"`)) problems.push(`worker contract: ${name} is offered but never documented`);
}

if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`\nok — ${offered} tools across three surfaces, all dispatched, closed and documented`);
