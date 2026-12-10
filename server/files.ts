/**
 * Pip's filesystem access for chat. Reads may walk the home directory (and a
 * project's workspace); writes are confined to the same roots and refuse the
 * obvious secret stores. Everything is capped so a huge tree can't bloat a
 * conversation.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, isAbsolute, join, normalize, relative, sep } from 'node:path';
import { runShell, runShellAsync } from './shell';

const HOME = homedir();
const DENY_WRITE = ['.ssh', '.gnupg', '.aws', '.password-store', 'Library/Keychains'];

function expand(input: string): string {
  if (input === '~') return HOME;
  if (input.startsWith('~/')) return join(HOME, input.slice(2));
  return input;
}

function roots(base?: string): string[] {
  return base ? [HOME, base] : [HOME];
}

function inside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** realpath for an existing target; for a new file, realpath its nearest parent. */
function realish(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    let parent = dirname(target);
    while (parent !== dirname(parent) && !existsSync(parent)) parent = dirname(parent);
    try {
      return join(realpathSync(parent), relative(parent, target));
    } catch {
      return target;
    }
  }
}

export interface Resolved {
  path: string;
  root: string;
}

export function resolvePath(input: string, base?: string): Resolved {
  const raw = expand(String(input ?? '').trim() || '.');
  const joined = isAbsolute(raw) ? raw : join(base ?? HOME, raw);
  const path = normalize(joined);
  const real = realish(path);
  const root = roots(base).find((r) => inside(realish(r), real));
  if (!root) throw new Error(`path is outside the home directory: ${input}`);
  return { path: real, root };
}

function denyWrite(target: string, root: string): void {
  const rel = relative(root, target);
  for (const d of DENY_WRITE) {
    if (rel === d || rel.startsWith(d + sep)) throw new Error(`refusing to write inside ${d}`);
  }
}

function human(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export interface FileResult {
  ok: boolean;
  output: string;
  path?: string;
  before?: string;
  after?: string;
  beforeExists?: boolean;
}

export function listDir(input: string, base?: string): FileResult {
  try {
    const { path } = resolvePath(input, base);
    const st = statSync(path);
    if (!st.isDirectory()) return { ok: false, output: `not a directory: ${path}`, path };
    const entries = readdirSync(path, { withFileTypes: true })
      .filter((e) => e.name !== '.git')
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    const shown = entries.map((e) => {
      const full = join(path, e.name);
      if (e.isDirectory()) return `${e.name}/`;
      try {
        return `${e.name} (${human(statSync(full).size)})`;
      } catch {
        return e.name;
      }
    });
    const more = entries.length > shown.length ? `\n… ${entries.length - shown.length} more` : '';
    return { ok: true, output: `${path}\n${shown.join('\n')}${more}`, path };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

/** Extract a PDF's text in-process (pdf.js legacy build — no external tool). */
async function pdfText(path: string): Promise<string> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(readFileSync(path));
  const doc = await getDocument({ data, useWorkerFetch: false, isEvalSupported: false }).promise;
  const pages: string[] = [];
  const last = Math.min(doc.numPages, 200);
  for (let i = 1; i <= last; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) pages.push(`--- page ${i} ---\n${text}`);
  }
  const more = doc.numPages > last ? `\n… (${doc.numPages - last} more pages)` : '';
  return pages.join('\n') + more;
}

export async function readFile(input: string, base?: string, offset?: unknown, limit?: unknown): Promise<FileResult> {
  try {
    const { path } = resolvePath(input, base);
    const st = statSync(path);
    if (!st.isDirectory()) {
      const isPdf = extname(path).toLowerCase() === '.pdf';
      let text = '';
      if (isPdf) {
        try {
          text = await pdfText(path);
        } catch (err) {
          return { ok: false, output: `could not read PDF ${path}: ${(err as Error).message}`, path };
        }
      } else {
        const buf = readFileSync(path);
        if (buf.subarray(0, 8192).includes(0)) return { ok: false, output: `binary file: ${path}`, path };
        text = buf.toString('utf8');
      }
      const lines = text.split('\n');
      const start = Math.max(1, Number(offset ?? 1) || 1);
      const count = Number(limit) > 0 ? Number(limit) : Math.max(1, lines.length);
      const end = Math.min(lines.length, start + count - 1);
      const body = lines.slice(start - 1, end).join('\n');
      return {
        ok: true,
        output: `${path}${isPdf ? ' (PDF text)' : ''} (lines ${start}-${end} of ${lines.length})\n${body}`,
        path,
      };
    }
    return { ok: false, output: `is a directory — use list_dir: ${path}`, path };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

/** Raw text for an editor: no line header, no clamping to a conversation. */
export interface FileText {
  ok: boolean;
  text: string;
  path?: string;
  size?: number;
  mtime?: number;
  output?: string;
}

export function readText(input: string, base?: string): FileText {
  try {
    const { path } = resolvePath(input, base);
    const st = statSync(path);
    if (st.isDirectory()) return { ok: false, text: '', path, output: `is a directory: ${path}` };
    const buf = readFileSync(path);
    if (buf.subarray(0, 8192).includes(0)) {
      return { ok: false, text: '', path, output: `binary file: ${path}` };
    }
    return { ok: true, text: buf.toString('utf8'), path, size: st.size, mtime: st.mtimeMs };
  } catch (err) {
    return { ok: false, text: '', output: (err as Error).message };
  }
}

export function writeFile(input: string, content: unknown, base?: string): FileResult {
  try {
    const { path, root } = resolvePath(input, base);
    denyWrite(path, root);
    const text = String(content ?? '');
    let before = '';
    let beforeExists = false;
    try {
      before = readFileSync(path, 'utf8');
      beforeExists = true;
    } catch {
      /* new file */
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, 'utf8');
    return {
      ok: true,
      output: `wrote ${path} (${human(Buffer.byteLength(text, 'utf8'))})`,
      path,
      before,
      after: text,
      beforeExists,
    };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

/** Replace one exact piece of text in a file. The model gets a precise error
 *  when the text is not there, or is there more than once, instead of a
 *  whole-file rewrite that quietly loses the rest of the file. */
export function editFile(
  input: string,
  oldText: string,
  newText: string,
  replaceAll = false,
  base?: string,
): FileResult {
  try {
    const { path, root } = resolvePath(input, base);
    denyWrite(path, root);
    const target = String(oldText ?? '');
    if (!target) return { ok: false, output: 'old_string is required', path };
    let before = '';
    let beforeExists = false;
    try {
      before = readFileSync(path, 'utf8');
      beforeExists = true;
    } catch {
      return { ok: false, output: `no such file: ${path}`, path };
    }
    const occurrences = before.split(target).length - 1;
    if (occurrences === 0) {
      return {
        ok: false,
        output: `that text is not in ${path}. Read the file and copy the exact characters, whitespace included.`,
        path,
      };
    }
    if (occurrences > 1 && !replaceAll) {
      const lines: number[] = [];
      let at = before.indexOf(target);
      while (at >= 0 && lines.length < 8) {
        lines.push(before.slice(0, at).split('\n').length);
        at = before.indexOf(target, at + 1);
      }
      return {
        ok: false,
        output: `that text appears ${occurrences} times in ${path} (lines ${lines.join(', ')}). Include more of the surrounding text to make it unique, or pass replace_all.`,
        path,
      };
    }
    const after = replaceAll ? before.split(target).join(String(newText ?? '')) : before.replace(target, String(newText ?? ''));
    writeFileSync(path, after, 'utf8');
    return {
      ok: true,
      output: `edited ${path} (${occurrences} replacement${occurrences === 1 ? '' : 's'})`,
      path,
      before,
      after,
      beforeExists,
    };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

/** Put a file back to an earlier state — the Revert button on a diff.
 *  `exists: false` means the write created the file, so reverting removes it. */
export function restoreFile(input: string, text: string, exists: boolean, base?: string): FileResult {
  try {
    const { path, root } = resolvePath(input, base);
    denyWrite(path, root);
    if (!exists) {
      if (existsSync(path)) unlinkSync(path);
      return { ok: true, output: `removed ${path}`, path, before: '', after: '', beforeExists: false };
    }
    const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, 'utf8');
    return { ok: true, output: `restored ${path}`, path, before, after: text, beforeExists: true };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

/** Run a shell command with the user's own PATH, from a directory under home. */export function runCommand(
  cmd: unknown,
  inputPath?: string,
  base?: string,
  timeoutMs = 120_000,
  extraEnv: Record<string, string> = {},
): FileResult {
  try {
    const command = String(cmd ?? '').trim();
    if (!command) return { ok: false, output: 'empty command' };
    let cwd = base ?? HOME;
    if (inputPath && inputPath.trim()) {
      const { path } = resolvePath(inputPath, base);
      cwd = statSync(path).isDirectory() ? path : dirname(path);
    }
    const result = runShell(cwd, command, timeoutMs, extraEnv);
    return {
      ok: result.ok,
      output: `${cwd}\n$ ${command}\n${result.output}`,
      path: cwd,
    };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

/** runCommand without blocking the engine: same contract, streamed output,
 *  and it stops when the turn is aborted. */
export async function runCommandAsync(
  cmd: unknown,
  inputPath?: string,
  base?: string,
  timeoutMs = 120_000,
  extraEnv: Record<string, string> = {},
  signal?: AbortSignal,
  onChunk?: (text: string) => void,
): Promise<FileResult> {
  try {
    const command = String(cmd ?? '').trim();
    if (!command) return { ok: false, output: 'empty command' };
    let cwd = base ?? HOME;
    if (inputPath && inputPath.trim()) {
      const { path } = resolvePath(inputPath, base);
      cwd = path;
    }
    const result = await runShellAsync(cwd, command, { timeoutMs, env: extraEnv, signal, onChunk });
    return {
      ok: result.ok,
      output: `${cwd}\n$ ${command}\n${result.output}`,
      path: cwd,
    };
  } catch (err) {
    return { ok: false, output: (err as Error).message };
  }
}

export interface BrowseEntry {
  name: string;
  path: string;
  dir: boolean;
  size?: number;
}

/** Structured directory listing for the chat path picker. */
export function browse(
  input: string,
  base?: string,
): { ok: boolean; path?: string; parent?: string | null; entries?: BrowseEntry[]; error?: string } {
  try {
    const { path } = resolvePath(input, base);
    const st = statSync(path);
    if (!st.isDirectory()) return { ok: false, error: `not a directory: ${path}` };
    const all = readdirSync(path, { withFileTypes: true }).map((e) => {
      const full = join(path, e.name);
      let size: number | undefined;
      if (!e.isDirectory()) {
        try {
          size = statSync(full).size;
        } catch {
          /* unreadable */
        }
      }
      return { name: e.name, path: full, dir: e.isDirectory(), size };
    });
    all.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
    const parent = path === HOME ? null : dirname(path);
    return { ok: true, path, parent, entries: all };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
