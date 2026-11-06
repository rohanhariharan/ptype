#!/usr/bin/env node
/**
 * Stamp the desktop app and Tauri bundle with the release tag before building.
 *
 *   TAG=v1.2.3 node scripts/set-version.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const raw = (process.argv[2] ?? process.env.TAG ?? '').trim();
const version = raw.replace(/^v/, '');
if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`set-version: invalid release tag ${raw ? `"${raw}"` : '(missing)'}`);
  process.exit(1);
}

function json(path) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  data.version = version;
  if (data.packages?.['']) data.packages[''].version = version;
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

json('desktop/package.json');
json('desktop/package-lock.json');
json('desktop/src-tauri/tauri.conf.json');

// The product was renamed from Motif to Typecode after v2.0.0 was published.
// Keep the bundle name pinned here so a stale config cannot ship Motif_*.dmg
// or Motif_*.exe again.
const tauriPath = 'desktop/src-tauri/tauri.conf.json';
const tauri = JSON.parse(readFileSync(tauriPath, 'utf8'));
if (tauri.productName !== 'Typecode') {
  console.log(`set-version: productName ${JSON.stringify(tauri.productName)} -> "Typecode"`);
  tauri.productName = 'Typecode';
  writeFileSync(tauriPath, JSON.stringify(tauri, null, 2) + '\n');
}

const cargoPath = 'desktop/src-tauri/Cargo.toml';
const cargo = readFileSync(cargoPath, 'utf8');
if (!/^version\s*=/m.test(cargo)) {
  console.error(`set-version: could not find package version in ${cargoPath}`);
  process.exit(1);
}
writeFileSync(cargoPath, cargo.replace(/^version\s*=\s*"[^"]+"/m, `version = "${version}"`));

const lockPath = 'desktop/src-tauri/Cargo.lock';
const lock = readFileSync(lockPath, 'utf8');
if (!/\[\[package\]\]\r?\nname = "ptype"\r?\nversion = "[^"]+"/.test(lock)) {
  console.error(`set-version: could not find ptype package in ${lockPath}`);
  process.exit(1);
}
writeFileSync(
  lockPath,
  lock.replace(/(\[\[package\]\]\r?\nname = "ptype"\r?\nversion = ")[^"]+(")/, `$1${version}$2`),
);

console.log(`set-version: ${version}`);
