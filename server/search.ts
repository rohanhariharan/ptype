import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tree } from './workspace';

/** Literal search and file finding. `search_workspace` is vector search over the
 *  index, which is fuzzy by nature; these two are exact, and a model that can
 *  grep stops guessing at file names. */

const MAX_FILE_BYTES = 400_000;

/** `**` across directories, `*` within one, `?` a character. */
export function globToRegExp(pattern: string): RegExp {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        out += '.*';
        i += 1;
        if (pattern[i + 1] === '/') i += 1;
      } else out += '[^/]*';
    } else if (ch === '?') out += '[^/]';
    else out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

function matches(pattern: string, path: string): boolean {
  const re = globToRegExp(pattern);
  if (re.test(path)) return true;
  // A bare pattern ("*.ts") matches at any depth, like a shell glob.
  if (!pattern.includes('/')) {
    const name = path.split('/').pop() ?? path;
    return globToRegExp(pattern).test(name);
  }
  return false;
}

export interface GrepHit {
  path: string;
  line: number;
  text: string;
}

export function grep(
  dir: string,
  pattern: string,
  opts: { glob?: string; max?: number; ignoreCase?: boolean } = {},
): { hits: GrepHit[]; files: number; truncated: boolean } {
  const source = (pattern ?? '').trim();
  if (!source) return { hits: [], files: 0, truncated: false };
  let re: RegExp;
  try {
    re = new RegExp(source, opts.ignoreCase ? 'i' : '');
  } catch {
    re = new RegExp(source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), opts.ignoreCase ? 'i' : '');
  }
  const max = Math.max(1, Math.min(400, opts.max ?? 80));
  const files = tree(dir, 4_000).filter((file) => !opts.glob || matches(opts.glob, file.path));
  const hits: GrepHit[] = [];
  let scanned = 0;
  let truncated = false;

  for (const file of files) {
    if (hits.length >= max) {
      truncated = true;
      break;
    }
    if (file.bytes > MAX_FILE_BYTES) continue;
    let text: string;
    try {
      text = readFileSync(join(dir, file.path), 'utf8');
    } catch {
      continue;
    }
    if (text.includes('\0')) continue;
    scanned += 1;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!re.test(lines[i])) continue;
      hits.push({ path: file.path, line: i + 1, text: lines[i].trim().slice(0, 220) });
      if (hits.length >= max) {
        truncated = true;
        break;
      }
    }
  }
  return { hits, files: scanned, truncated };
}

export function find(dir: string, pattern: string, max = 200): { files: string[]; truncated: boolean } {
  const source = (pattern ?? '').trim() || '**/*';
  const all = tree(dir, 8_000);
  const matched = all.filter((file) => matches(source, file.path));
  // Newest first: the file you just touched is usually the one you want.
  matched.sort((a, b) => b.mtime - a.mtime);
  const limit = Math.max(1, Math.min(1_000, max));
  return { files: matched.slice(0, limit).map((file) => file.path), truncated: matched.length > limit };
}
