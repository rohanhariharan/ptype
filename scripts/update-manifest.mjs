#!/usr/bin/env node
/**
 * Build downloads/latest.json for the in-app updater from the signed bundles
 * the release workflow just produced.
 *
 *   node scripts/update-manifest.mjs <downloadsDir> <tag>
 *
 * Tauri signs updater artifacts (<bundle>.app.tar.gz, *.nsis.zip, *.AppImage.tar.gz)
 * and writes a .sig next to each. This pairs them into the platform map the
 * updater reads: darwin-aarch64, darwin-x86_64, windows-x86_64, linux-x86_64.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'downloads';
const tag = process.argv[3] ?? '';
const version = tag.replace(/^v/, '');

/** Tauri names updater bundles with the arch; map them to its platform keys. */
function platformOf(name) {
  const n = name.toLowerCase();
  const arm = /aarch64|arm64/.test(n);
  if (n.endsWith('.app.tar.gz')) return arm ? 'darwin-aarch64' : 'darwin-x86_64';
  // Windows updates install the NSIS setup executable itself.
  if (n.endsWith('-setup.exe')) return 'windows-x86_64';
  if (n.endsWith('.appimage.tar.gz')) return arm ? 'linux-aarch64' : 'linux-x86_64';
  return null;
}

const dir = join(root, tag);
const platforms = {};

if (existsSync(dir)) {
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.sig')) continue;
    const file = name.slice(0, -'.sig'.length);
    const platform = platformOf(file);
    if (!platform) continue;
    platforms[platform] = {
      signature: readFileSync(join(dir, name), 'utf8').trim(),
      url: `https://ptype.app/downloads/${tag}/${file}`,
    };
  }
}

if (!Object.keys(platforms).length) {
  console.log('updater: no signed bundles in this release — leaving latest.json alone');
  process.exit(0);
}

if (!version) {
  console.error('updater: a version tag is required');
  process.exit(1);
}

const payload = {
  version,
  notes: `Typecode ${version}`,
  pub_date: new Date().toISOString(),
  platforms,
};

writeFileSync(join(root, 'latest.json'), `${JSON.stringify(payload, null, 2)}\n`);
console.log(`updater: ${version} · ${Object.keys(platforms).join(', ')}`);
