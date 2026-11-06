#!/usr/bin/env node
/**
 * Build downloads/manifest.json for the ptype website from the release folders
 * under downloads/ (one folder per tag). The release workflow drops the freshly
 * built installers into downloads/<tag>/ and then runs this.
 *
 *   node scripts/site-manifest.mjs <downloadsDir> <latestTag>
 */
import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'downloads';
const latest = process.argv[3] ?? '';

const PRODUCT = 'Typecode';

/**
 * v2.0.0 was built and published while the app was still called Motif, so its
 * files are Motif_*. The product name has been Typecode since the rename; make
 * the manifest say so. Renaming the published file keeps the download URL and
 * the visible name in agreement (the installer reads this manifest, not a
 * hard-coded filename).
 */
const LEGACY_PREFIX = /^(motif|axle|ptype)([_-])/i;

function canonicalName(name) {
  if (!LEGACY_PREFIX.test(name)) return name;
  const sep = name.toLowerCase().endsWith('.rpm') ? '-' : '_';
  return name.replace(LEGACY_PREFIX, `${PRODUCT}${sep}`);
}

function normaliseDir(dir) {
  for (const name of readdirSync(dir)) {
    const next = canonicalName(name);
    if (next === name) continue;
    const from = join(dir, name);
    const to = join(dir, next);
    if (existsSync(to)) continue;
    try {
      renameSync(from, to);
      console.log(`manifest: renamed ${name} -> ${next}`);
    } catch {
      /* keep the original name if the filesystem refuses the rename */
    }
  }
}

function classify(name) {
  const n = name.toLowerCase();
  const arch = /aarch64|arm64|silicon/.test(n) ? 'arm64' : /x86_64|x64|amd64|intel/.test(n) ? 'x64' : '';
  if (n.endsWith('.dmg')) {
    if (arch === 'arm64') return { os: 'macOS', arch: 'Apple silicon' };
    if (arch === 'x64') return { os: 'macOS', arch: 'Intel' };
    return { os: 'macOS', arch: '' };
  }
  if (n.endsWith('.exe')) return { os: 'Windows', arch: arch || 'x64' };
  if (n.endsWith('.msi')) return { os: 'Windows', arch: arch || 'x64' };
  if (n.endsWith('.appimage')) return { os: 'Linux', arch: arch || 'x64' };
  if (n.endsWith('.deb')) return { os: 'Linux', arch: arch || 'x64' };
  if (n.endsWith('.rpm')) return { os: 'Linux', arch: arch || 'x64' };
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
  normaliseDir(dir);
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
    .sort((a, b) => {
      const order = { macOS: 0, Windows: 1, Linux: 2 };
      return (order[a.os] ?? 9) - (order[b.os] ?? 9) || a.arch.localeCompare(b.arch) || a.name.localeCompare(b.name);
    });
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
  product: PRODUCT,
  latest: top?.tag ?? '',
  version: (top?.tag ?? '').replace(/^v/, ''),
  published: top?.date ?? '',
  macos_arm64: url((a) => a.os === 'macOS' && /silicon/i.test(a.arch)),
  macos_x64: url((a) => a.os === 'macOS' && /intel/i.test(a.arch)),
  windows_x64:
    url((a) => a.os === 'Windows' && a.arch === 'x64' && a.name.endsWith('.exe')) ||
    url((a) => a.os === 'Windows' && a.arch === 'x64'),
  windows_arm64:
    url((a) => a.os === 'Windows' && a.arch === 'arm64' && a.name.endsWith('.exe')) ||
    url((a) => a.os === 'Windows' && a.arch === 'arm64'),
  linux_x64:
    url((a) => a.os === 'Linux' && a.arch === 'x64' && a.name.endsWith('.AppImage')) ||
    url((a) => a.os === 'Linux' && a.arch === 'x64' && a.name.endsWith('.deb')) ||
    url((a) => a.os === 'Linux' && a.arch === 'x64'),
  linux_arm64:
    url((a) => a.os === 'Linux' && a.arch === 'arm64' && a.name.endsWith('.AppImage')) ||
    url((a) => a.os === 'Linux' && a.arch === 'arm64' && a.name.endsWith('.deb')) ||
    url((a) => a.os === 'Linux' && a.arch === 'arm64'),
  releases,
};

writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`manifest: ${manifest.latest} · ${releases.length} release(s) · ${top?.assets.length ?? 0} asset(s)`);
