/**
 * A file that was just written should look like the rest of the repository.
 * If the project has a formatter on disk, run it on that one file — silently,
 * quickly, and never at the cost of the write itself.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';

const PRETTIER_EXT = new Set([
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
  '.scss',
  '.less',
  '.md',
  '.mdx',
  '.html',
  '.yml',
  '.yaml',
]);

function isFile(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isFile();
  } catch {
    return false;
  }
}

const PRETTIER_CONFIG = [
  '.prettierrc',
  '.prettierrc.json',
  '.prettierrc.yml',
  '.prettierrc.yaml',
  '.prettierrc.js',
  '.prettierrc.cjs',
  'prettier.config.js',
  'prettier.config.cjs',
  'prettier.config.mjs',
];

/** Whether this directory has a prettier config of its own. */
function hasPrettierConfig(dir: string): boolean {
  if (PRETTIER_CONFIG.some((name) => isFile(join(dir, name)))) return true;
  try {
    const pkg = join(dir, 'package.json');
    return isFile(pkg) && /"prettier"\s*:/.test(readFileSync(pkg, 'utf8'));
  } catch {
    return false;
  }
}

/**
 * The nearest formatter for this file: a prettier binary with a config beside
 * it. Without a config, prettier would reformat a file to its own defaults and
 * the diff would show every line as changed, so it does not run.
 */
function findPrettier(from: string): string | null {
  let dir = from;
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = join(dir, 'node_modules', '.bin', 'prettier');
    if (isFile(candidate) && hasPrettierConfig(dir)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function has(bin: string): boolean {
  try {
    const r = spawnSync('which', [bin], { encoding: 'utf8', timeout: 2_000 });
    return r.status === 0 && !!r.stdout.trim();
  } catch {
    return false;
  }
}

/**
 * Format one file in place. Returns the formatter's name when it ran, or an
 * empty string when there was nothing to run. Failures are silent: a formatter
 * that is misconfigured must not turn a successful write into a failed one.
 */
export function formatFile(path: string, cwd?: string): string {
  if (!isFile(path)) return '';
  const ext = extname(path).toLowerCase();
  const dir = dirname(path);
  const run = (bin: string, args: string[]): boolean => {
    try {
      const r = spawnSync(bin, args, { cwd: cwd ?? dir, encoding: 'utf8', timeout: 15_000 });
      return r.status === 0;
    } catch {
      return false;
    }
  };

  if (PRETTIER_EXT.has(ext)) {
    const bin = findPrettier(dir);
    if (bin && run(bin, ['--write', '--log-level', 'silent', path])) return 'prettier';
  }
  if (ext === '.go' && has('gofmt')) {
    if (run('gofmt', ['-w', path])) return 'gofmt';
  }
  if (ext === '.rs' && has('rustfmt')) {
    if (run('rustfmt', ['--edition', '2021', path])) return 'rustfmt';
  }
  return '';
}

/** A one-line note for the tool result, or '' when nothing ran. */
export function formatNote(path: string, cwd?: string): string {
  const used = formatFile(path, cwd);
  if (!used) return '';
  return `\n(formatted with ${used}${cwd ? ` in ${relative(cwd, path) || path}` : ''})`;
}
