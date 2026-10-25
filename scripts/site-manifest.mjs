#!/usr/bin/env node
/**
 * Build downloads/manifest.json for the ptype website from the release folders
 * under downloads/ (one folder per tag). The release workflow drops the freshly
 * built installers into downloads/<tag>/ and then runs this.
 *
 *   node scripts/site-manifest.mjs <downloadsDir> <latestTag>
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'downloads';
const latest = process.argv[3] ?? '';

function classify(name) {
  const n = name.toLowerCase();
  if (n.endsWith('.dmg')) {
    if (n.includes('aarch64') || n.includes('arm64') || n.includes('silicon')) return { os: 'macOS', arch: 'Apple silicon' };
    if (n.includes('x64') || n.includes('x86_64') || n.includes('intel')) return { os: 'macOS', arch: 'Intel' };
    return { os: 'macOS', arch: '' };
  }
  if (n.endsWith('.exe')) return { os: 'Windows', arch: 'x64' };
  if (n.endsWith('.msi')) return { os: 'Windows', arch: 'x64' };
  return null;
}

const tagDirs = readdirSync(root).filter((d) => /^v\d/.test(d) && statSync(join(root, d)).isDirectory());

// Keep each release's original date. A fresh git checkout resets directory
// mtimes, so without this every old release would look published today.
const manifestPath = join(root, 'manifest.json');
let previous = { releases: [] };
if (existsSync(manifestPath)) {
  try {
    previous = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    /* first run / malformed manifest — fall back to the directory mtime */
  }
}
const previousDates = new Map((previous.releases ?? []).map((r) => [r.tag, r.date]));

const releases = tagDirs.map((tag) => {
  const dir = join(root, tag);
  const assets = readdirSync(dir)
    .map((name) => ({ name, c: classify(name) }))
    .filter((x) => x.c)
    .map((x) => ({
      name: x.name,
      os: x.c.os,
      arch: x.c.arch,
      size: statSync(join(dir, x.name)).size,
      url: `/downloads/${tag}/${x.name}`,
    }))
    .sort((a, b) => (a.os === 'macOS' ? 0 : 1) - (b.os === 'macOS' ? 0 : 1) || a.arch.localeCompare(b.arch));
  return { tag, date: previousDates.get(tag) ?? statSync(dir).mtime.toISOString(), assets };
});

// newest tag first (numeric-aware)
const key = (t) => t.replace(/^v/, '').split(/[.\-]/).map((s) => parseInt(s, 10) || 0);
releases.sort((a, b) => {
  const x = key(a.tag);
  const y = key(b.tag);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((y[i] || 0) !== (x[i] || 0)) return (y[i] || 0) - (x[i] || 0);
  }
  return 0;
});

const top = releases.find((r) => r.tag === latest) ?? releases[0];
const url = (pred) => top?.assets.find(pred)?.url ?? '';

const manifest = {
  latest: top?.tag ?? '',
  version: (top?.tag ?? '').replace(/^v/, ''),
  published: top?.date ?? '',
  macos_arm64: url((a) => a.os === 'macOS' && /silicon/i.test(a.arch)),
  macos_x64: url((a) => a.os === 'macOS' && /intel/i.test(a.arch)),
  windows_x64:
    url((a) => a.os === 'Windows' && a.name.endsWith('.exe')) || url((a) => a.os === 'Windows'),
  releases,
};

writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`manifest: ${manifest.latest} · ${releases.length} release(s) · ${top?.assets.length ?? 0} asset(s)`);
