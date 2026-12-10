import { execFile } from 'node:child_process';
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { isGitRepo, openRepo, type OpenRepoResult } from './repo';
import type { Store } from './store';

export type RepoSetupStep = 'check' | 'init' | 'readme' | 'add' | 'commit' | 'github' | 'project';

export interface RepoSetupEvent {
  step: RepoSetupStep;
  status: 'active' | 'done' | 'error' | 'info';
  label: string;
  detail?: string;
  progress: number;
  project?: { id: string; title: string };
}

interface RunResult {
  ok: boolean;
  output: string;
}

function run(file: string, args: string[], cwd: string, timeoutMs = 120_000): Promise<RunResult> {
  return new Promise((resolvePromise) => {
    execFile(
      file,
      args,
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
          GH_PROMPT_DISABLED: '1',
          GH_NO_UPDATE_NOTIFIER: '1',
          NO_COLOR: '1',
        },
      },
      (error, stdout, stderr) => {
        const output = `${stdout ?? ''}${stderr ?? ''}`.trim();
        resolvePromise({ ok: !error, output: output || (error ? error.message : 'ok') });
      },
    );
  });
}

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'project';
}

function attach(store: Store, opened: OpenRepoResult, title: string) {
  const existing = store.projectByRepo(opened.repo);
  if (existing) {
    store.setProjectRoot(existing.id, opened);
    store.setProjectCommands(existing.id, opened.commands);
    return store.project(existing.id)!;
  }
  const project = store.createProject(title, `Repository: ${opened.repo}`, undefined, undefined, 'dev-demo');
  store.setProjectRoot(project.id, opened);
  store.setProjectCommands(project.id, opened.commands);
  store.addEvent({
    kind: 'project',
    title: `opened “${opened.name}” from ${opened.repo}`,
    detail: `${opened.mode === 'worktree' ? 'worktree' : 'checkout'} on ${opened.branch} → ${opened.root}`,
    project_id: project.id,
  });
  return store.project(project.id)!;
}

/**
 * Initialize a folder as a repository, optionally create it on GitHub with gh,
 * then open it as a project. Every step is streamed so the setup modal can show
 * a real progress bar rather than a spinner.
 */
export async function* setupRepository(
  store: Store,
  input: { path?: string; name?: string; visibility?: 'private' | 'public'; github?: boolean },
): AsyncGenerator<RepoSetupEvent> {
  const raw = (input.path ?? '').trim();
  if (!raw) {
    yield { step: 'check', status: 'error', label: 'No folder was selected', progress: 0 };
    return;
  }
  const dir = resolve(raw);
  try {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
      yield { step: 'check', status: 'error', label: 'That folder does not exist', detail: dir, progress: 0 };
      return;
    }
  } catch (err) {
    yield { step: 'check', status: 'error', label: 'That folder cannot be read', detail: (err as Error).message, progress: 0 };
    return;
  }

  const name = slug(input.name || basename(dir) || 'project');
  const visibility = input.visibility === 'public' ? 'public' : 'private';
  const wantsGithub = input.github !== false;

  yield { step: 'check', status: 'done', label: 'Folder found', detail: dir, progress: 8 };

  if (isGitRepo(dir)) {
    yield { step: 'init', status: 'info', label: 'Already a git repository', progress: 22 };
  } else {
    yield { step: 'init', status: 'active', label: 'Initializing git', progress: 12 };
    const init = await run('git', ['init'], dir);
    if (!init.ok) {
      yield { step: 'init', status: 'error', label: 'git init failed', detail: init.output, progress: 12 };
      return;
    }
    yield { step: 'init', status: 'done', label: 'Initialized git', progress: 25 };
  }

  // An empty repository cannot be committed; give it a README first.
  try {
    const entries = readdirSync(dir).filter((entry) => entry !== '.git');
    if (!entries.length) {
      writeFileSync(join(dir, 'README.md'), `# ${name}\n`, 'utf8');
      yield { step: 'readme', status: 'done', label: 'Added README.md', progress: 38 };
    } else {
      yield { step: 'readme', status: 'info', label: 'Using the files already in the folder', progress: 38 };
    }
  } catch (err) {
    yield { step: 'readme', status: 'error', label: 'Could not inspect the folder', detail: (err as Error).message, progress: 38 };
  }

  yield { step: 'add', status: 'active', label: 'Staging files', progress: 44 };
  const add = await run('git', ['add', '-A'], dir);
  if (!add.ok) {
    yield { step: 'add', status: 'error', label: 'git add failed', detail: add.output, progress: 44 };
    return;
  }
  yield { step: 'add', status: 'done', label: 'Staged the files', progress: 54 };

  // Use the person's git identity when it exists; otherwise a local fallback
  // so the first commit does not fail on a fresh machine.
  const userName = await run('git', ['config', 'user.name'], dir);
  const userEmail = await run('git', ['config', 'user.email'], dir);
  const identity =
    userName.ok && userName.output && userEmail.ok && userEmail.output
      ? []
      : ['-c', 'user.name=proto Engine', '-c', 'user.email=ptype@local'];

  yield { step: 'commit', status: 'active', label: 'Writing the first commit', progress: 60 };
  const commitArgs = identity.length
    ? ['-c', 'user.name=proto Engine', '-c', 'user.email=ptype@local', 'commit', '--allow-empty', '-m', 'Initial commit']
    : ['commit', '--allow-empty', '-m', 'Initial commit'];
  const committed = await run('git', commitArgs, dir);
  if (!committed.ok) {
    yield { step: 'commit', status: 'error', label: 'git commit failed', detail: committed.output, progress: 60 };
    return;
  }
  yield { step: 'commit', status: 'done', label: 'Committed the initial state', progress: 72 };

  if (wantsGithub) {
    yield { step: 'github', status: 'active', label: 'Creating the GitHub repository', progress: 78 };
    const gh = await run('gh', ['--version'], dir, 10_000);
    if (!gh.ok) {
      yield {
        step: 'github',
        status: 'error',
        label: 'GitHub CLI is not installed',
        detail: 'Install gh, or use the manual tab. The local repository is ready.',
        progress: 84,
      };
    } else {
      const auth = await run('gh', ['auth', 'status'], dir, 10_000);
      if (!auth.ok) {
        yield {
          step: 'github',
          status: 'error',
          label: 'GitHub CLI is not signed in',
          detail: 'Run gh auth login, or use the manual tab. The local repository is ready.',
          progress: 84,
        };
      } else {
        const created = await run(
          'gh',
          ['repo', 'create', name, `--${visibility}`, '--source=.', '--remote=origin', '--push'],
          dir,
          60_000,
        );
        if (!created.ok) {
          yield {
            step: 'github',
            status: 'error',
            label: 'Could not create the GitHub repository',
            detail: created.output,
            progress: 84,
          };
        } else {
          yield { step: 'github', status: 'done', label: `Created github.com/${name}`, progress: 90 };
        }
      }
    }
  } else {
    yield { step: 'github', status: 'info', label: 'Skipped GitHub', progress: 90 };
  }

  yield { step: 'project', status: 'active', label: 'Opening the repository', progress: 94 };
  try {
    const opened = openRepo(dir, { mode: 'worktree' });
    const project = attach(store, opened, name || opened.name);
    yield {
      step: 'project',
      status: 'done',
      label: `Opened “${project.title}”`,
      progress: 100,
      project: { id: project.id, title: project.title },
    };
  } catch (err) {
    yield { step: 'project', status: 'error', label: 'Could not open the repository', detail: (err as Error).message, progress: 94 };
  }
}
