#!/usr/bin/env node
/**
 * Compile the ptype engine into a single self-contained native binary, so the
 * shipped app needs no Node.js install. Uses Node's Single Executable
 * Application support: esbuild bundles the server to one CommonJS file, that
 * becomes a SEA blob, and the blob is injected into a copy of the Node runtime
 * (then re-signed on macOS).
 *
 *   node scripts/build-engine.mjs [--target <triple>]
 *
 * To build when the current node lacks the SEA fuse (e.g. Homebrew Node 26),
 * name a runtime that has it:
 *
 *   ENGINE_NODE=/path/to/node22-or-24 node scripts/build-engine.mjs
 *
 * Output: desktop/src-tauri/binaries/ptype-engine-<triple>[.exe] — the naming
 * Tauri's `bundle.externalBin` expects.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const targetArg = argv.includes('--target') ? argv[argv.indexOf('--target') + 1] : process.env.ENGINE_TARGET;

function hostTriple() {
  const a = process.arch;
  if (process.platform === 'darwin') return a === 'arm64' ? 'aarch64-apple-darwin' : 'x86_64-apple-darwin';
  if (process.platform === 'win32') return 'x86_64-pc-windows-msvc';
  return a === 'arm64' ? 'aarch64-unknown-linux-gnu' : 'x86_64-unknown-linux-gnu';
}

const triple = targetArg || hostTriple();
const isWin = triple.includes('windows');
const isMac = triple.includes('apple-darwin');
const name = `ptype-engine-${triple}${isWin ? '.exe' : ''}`;

const tmp = join(root, '.engine-build');
const outDir = join(root, 'desktop/src-tauri/binaries');
const out = join(outDir, name);

const hostWin = process.platform === 'win32';
const bin = (name) => join(root, 'node_modules', '.bin', hostWin ? `${name}.cmd` : name);
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', shell: hostWin, ...opts });

const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
// The engine is the Node runtime itself with a blob injected at the SEA fuse.
// Not every Node build ships that fuse — Homebrew's Node 26 does not — so let
// a known-good runtime be named explicitly with ENGINE_NODE.
const runtime = process.env.ENGINE_NODE || process.execPath;
if (!readFileSync(runtime).includes(SEA_FUSE)) {
  throw new Error(
    `The Node runtime at ${runtime} has no SEA fuse, so the engine blob cannot be injected.\n` +
      `Set ENGINE_NODE to a Node build that supports single-executable applications (22 or 24), e.g.\n` +
      `  ENGINE_NODE=/path/to/node node scripts/build-engine.mjs`,
  );
}

console.log(`· engine → ${name}`);
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
mkdirSync(outDir, { recursive: true });

// 1. bundle the server to one CommonJS file (SEA runs a CJS main script)
const bundle = join(tmp, 'engine.cjs');
run(bin('esbuild'), [
  'server/index.ts',
  '--bundle',
  '--platform=node',
  '--format=cjs',
  '--outfile=' + bundle,
]);

// 2. blob — must be produced by the very same Node we inject into
const cfg = join(tmp, 'sea-config.json');
writeFileSync(
  cfg,
  JSON.stringify({ main: bundle, output: join(tmp, 'engine.blob'), disableExperimentalSEAWarning: true }),
);
run(runtime, ['--experimental-sea-config', cfg]);

// 3. copy the runtime and inject the blob
copyFileSync(runtime, out);
chmodSync(out, 0o755);
const postject = bin('postject');
const inject = [out, 'NODE_SEA_BLOB', join(tmp, 'engine.blob'), '--sentinel-fuse', SEA_FUSE];
if (isMac) {
  // a signed binary can't be modified: strip the signature first, re-sign after
  try {
    run('codesign', ['--remove-signature', out]);
  } catch {
    /* unsigned already */
  }
  inject.push('--macho-segment-name', 'NODE_SEA');
}
run(postject, inject);
if (isMac) run('codesign', ['--sign', '-', '--force', out]);

rmSync(tmp, { recursive: true, force: true });
console.log(`✓ wrote ${out}`);
