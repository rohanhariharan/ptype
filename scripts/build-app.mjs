#!/usr/bin/env node
/**
 * Build the desktop app end to end: engine, API bundle, then the Tauri shell.
 *
 * `tauri build` reuses desktop/src-tauri/binaries/ptype-engine-* as-is — it does
 * not regenerate it. Shipping a fresh app around an old engine is invisible
 * until a feature that lives in the engine is missing, so this script exists to
 * make that impossible.
 *
 *   ENGINE_NODE=/path/to/node-22-or-24 node scripts/build-app.mjs
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: 'inherit', cwd: root, ...opts });

const target = process.argv[2] ?? `${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-apple-darwin`;
const engineNode = process.env.ENGINE_NODE;

if (!engineNode || !existsSync(engineNode)) {
  console.error(
    'ENGINE_NODE must point at a Node 22 or 24 build — Homebrew\'s Node has the SEA fuse disabled.\n' +
      '  ENGINE_NODE=/path/to/node node scripts/build-app.mjs',
  );
  process.exit(1);
}

const binary = join(root, 'desktop/src-tauri/binaries', `ptype-engine-${target}`);
const before = existsSync(binary) ? statSync(binary).mtimeMs : 0;

run('node', ['scripts/build-engine.mjs', '--target', target], { env: { ...process.env, ENGINE_NODE: engineNode } });
run('npm', ['run', 'build:api']);
copyFileSync(join(root, 'server/dist/server.mjs'), join(root, 'desktop/src-tauri/resources/server.mjs'));

const after = existsSync(binary) ? statSync(binary).mtimeMs : 0;
if (after <= before) {
  console.error('the engine binary did not change — refusing to package a stale engine');
  process.exit(1);
}

run('npx', ['tauri', 'build', '--target', target, '--bundles', process.env.BUNDLES ?? 'app'], {
  cwd: join(root, 'desktop'),
  env: { ...process.env, PATH: `${process.env.HOME}/.cargo/bin:${process.env.PATH}` },
});
