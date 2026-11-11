import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { rootDir, projectSlug } from './workspace';
import { detectCommands, type ProjectCommands } from './toolchain';

/**
 * Open a real repository without touching the person's checkout.
 *
 * The default is a git worktree on a fresh `typecode/<slug>` branch. The
 * original repository keeps its branch and its uncommitted changes; the agent
 * gets an isolated tree it can edit, test and commit. `direct` mode is an
 * explicit opt-out for people who want the agent in their own checkout.
 *
 * An empty repository (no HEAD yet) falls back to a copied tree with its own
 * initial commit, because git has nothing to make a worktree from.
 */

const SKIP_COPY = new Set([
  '.git', 'node_modules', '.next', 'dist', 'build', 'target', '.venv', 'venv',
  '__pycache__', '.pytest_cache', '.mypy_cache', 'coverage', '.turbo',
]);

const GIT_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  PATH: [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(':'),
  GIT_TERMINAL_PROMPT: '0',
};

function git(args: string[], cwd: string, allowFail = false): string {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: GIT_ENV,
      timeout: 60_000,
    }).trim();
  } catch (err) {
    if (allowFail) return '';
    const e = err as { stderr?: Buffer | string; message?: string };
    const detail = String(e.stderr ?? '').trim() || e.message || 'git failed';
    throw new Error(`git ${args.join(' ')}: ${detail}`);
  }
}

function canonical(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

function directoryOf(input: string): string {
  const abs = resolve(input.trim());
  try {
    return statSync(abs).isDirectory() ? abs : dirname(abs);
  } catch {
    throw new Error(`not a folder: ${input}`);
  }
}

export interface RepoInfo {
  repo: string;
  name: string;
  branch: string;
  head: string;
  dirty: boolean;
}

export function isGitRepo(input: string): boolean {
  try {
    return !!git(['-C', directoryOf(input), 'rev-parse', '--show-toplevel'], directoryOf(input), true);
  } catch {
    return false;
  }
}

/** The real top-level repository for a folder (or a folder inside one). */
export function repoInfo(input: string): RepoInfo {
  const start = directoryOf(input);
  const repo = git(['-C', start, 'rev-parse', '--show-toplevel'], start, true);
  if (!repo) throw new Error(`not a git repository: ${input}`);
  const branch = git(['-C', repo, 'branch', '--show-current'], repo, true) || git(['-C', repo, 'rev-parse', '--short', 'HEAD'], repo, true) || 'detached';
  const head = git(['-C', repo, 'rev-parse', '--short', 'HEAD'], repo, true);
  const dirty = !!git(['-C', repo, 'status', '--porcelain'], repo, true);
  return { repo, name: basename(repo), branch, head, dirty };
}

function branchExists(repo: string, branch: string): boolean {
  return !!git(['-C', repo, 'show-ref', '--verify', '--quiet', `refs/heads/${branch}`], repo, true) ||
    !!git(['-C', repo, 'rev-parse', '--verify', '--quiet', branch], repo, true);
}

function worktreePath(repo: string): string {
  const id = createHash('sha1').update(repo).digest('hex').slice(0, 8);
  return join(rootDir(), 'repos', `${projectSlug(basename(repo))}-${id}`);
}

function existingWorktree(repo: string, dir: string): { root: string; branch: string } | null {
  if (!existsSync(dir)) return null;
  try {
    if (!statSync(dir).isDirectory()) return null;
  } catch {
    return null;
  }
  const top = git(['-C', dir, 'rev-parse', '--show-toplevel'], dir, true);
  if (!top || canonical(top) !== canonical(dir)) return null;
  const branch = git(['-C', dir, 'branch', '--show-current'], dir, true);
  // A plain subdirectory of the repo would pass the toplevel check only if it
  // is the worktree root; compare the common git dir with the repo's.
  const common = git(['-C', dir, 'rev-parse', '--git-common-dir'], dir, true);
  const repoCommon = git(['-C', repo, 'rev-parse', '--git-common-dir'], repo, true);
  if (common && repoCommon) {
    const a = canonical(resolve(dir, common));
    const b = canonical(resolve(repo, repoCommon));
    if (a !== b) return null;
  }
  try {
    if (!readdirSync(dir).length) return null;
  } catch {
    return null;
  }
  return { root: dir, branch: branch || 'detached' };
}

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    if (SKIP_COPY.has(name)) continue;
    const src = join(from, name);
    const dest = join(to, name);
    let st;
    try {
      st = statSync(src);
    } catch {
      continue;
    }
    if (st.isDirectory()) copyTree(src, dest);
    else if (st.isFile()) cpSync(src, dest);
  }
}

function addWorktree(repo: string, dir: string, branch: string): string {
  mkdirSync(dirname(dir), { recursive: true });
  // A worktree the person deleted by hand leaves a stale registration behind
  // that makes its branch look checked out. Drop those first.
  git(['-C', repo, 'worktree', 'prune'], repo, true);
  if (existsSync(dir)) {
    // Never delete an unknown directory. Fall back to a unique sibling.
    const alt = `${dir}-${Date.now().toString(36)}`;
    dir = alt;
  }
  const hasHead = !!git(['-C', repo, 'rev-parse', '--verify', 'HEAD'], repo, true);
  if (!hasHead) {
    try {
      git(['-C', repo, 'worktree', 'add', '--orphan', '-b', branch, dir], repo);
      return dir;
    } catch {
      // Older git without --orphan: copy the tree and make an initial commit.
      copyTree(repo, dir);
      if (!existsSync(join(dir, '.git'))) git(['init', '-q'], dir);
      git(['add', '-A'], dir, true);
      git(['-c', 'user.email=typecode@local', '-c', 'user.name=typecode', 'commit', '-q', '-m', 'typecode: initial workspace', '--allow-empty'], dir, true);
      git(['checkout', '-q', '-b', branch], dir, true);
      return dir;
    }
  }

  // Reuse an existing branch when it is not checked out somewhere else,
  // otherwise create a fresh one. Never force a branch the person is using.
  if (branchExists(repo, branch)) {
    try {
      git(['-C', repo, 'worktree', 'add', dir, branch], repo);
      return dir;
    } catch {
      /* checked out elsewhere — use a unique branch below */
    }
  }
  for (let n = 1; n <= 20; n++) {
    const candidate = n === 1 ? branch : `${branch}-${n}`;
    if (branchExists(repo, candidate)) continue;
    try {
      git(['-C', repo, 'worktree', 'add', '-b', candidate, dir], repo);
      return dir;
    } catch {
      /* try the next name */
    }
  }
  throw new Error(`could not create a worktree for ${repo}`);
}

export interface OpenRepoOptions {
  /** `worktree` (default) protects the original checkout; `direct` uses it. */
  mode?: 'worktree' | 'direct';
  /** Optional branch name for the worktree. */
  branch?: string;
}

export interface OpenRepoResult {
  repo: string;
  root: string;
  branch: string;
  name: string;
  mode: 'worktree' | 'direct';
  worktree: boolean;
  dirty: boolean;
  commands: ProjectCommands;
}

export function openRepo(input: string, opts: OpenRepoOptions = {}): OpenRepoResult {
  if (!input || !input.trim()) throw new Error('a folder path is required');
  const info = repoInfo(input);
  const mode = opts.mode === 'direct' ? 'direct' : 'worktree';

  if (mode === 'direct') {
    const commands = detectCommands(info.repo);
    return {
      repo: info.repo,
      root: info.repo,
      branch: info.branch,
      name: info.name,
      mode,
      worktree: false,
      dirty: info.dirty,
      commands,
    };
  }

  const dir = worktreePath(info.repo);
  const existing = existingWorktree(info.repo, dir);
  if (existing) {
    return {
      repo: info.repo,
      root: existing.root,
      branch: existing.branch,
      name: info.name,
      mode,
      worktree: true,
      dirty: info.dirty,
      commands: detectCommands(existing.root),
    };
  }

  const baseBranch = (opts.branch?.trim() || `typecode/${projectSlug(info.name)}`).replace(/[^A-Za-z0-9._/-]+/g, '-');
  const root = addWorktree(info.repo, dir, baseBranch);
  const branch = git(['-C', root, 'branch', '--show-current'], root, true) || baseBranch;

  return {
    repo: info.repo,
    root,
    branch,
    name: info.name,
    mode,
    worktree: true,
    dirty: info.dirty,
    commands: detectCommands(root),
  };
}

/** Remove a worktree this app created, leaving the branch and repo alone. */
export function closeRepo(root: string): boolean {
  try {
    if (!existsSync(root)) return false;
    const common = git(['-C', root, 'rev-parse', '--git-common-dir'], root, true);
    if (!common) return false;
    const commonAbs = resolve(root, common);
    const repo = dirname(commonAbs);
    git(['-C', repo, 'worktree', 'remove', '--force', root], repo, true);
    return true;
  } catch {
    return false;
  }
}

/** Refresh the commands for an existing project root. */
export function commandsFor(root: string): ProjectCommands {
  return detectCommands(root);
}

/** A short, human label for a repository's branch state. */
export function describeRepo(info: RepoInfo): string {
  return `${info.name} · ${info.branch}${info.dirty ? ' · uncommitted changes' : ''}`;
}
