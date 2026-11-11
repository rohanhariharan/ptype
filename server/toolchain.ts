import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ProjectCommands } from '../os';

/**
 * Detect the commands a repository already uses, so the worker runs the
 * project's own test/build/lint/dev instead of inventing a stack.
 *
 * This is deliberately read-only and cheap: manifests and lockfiles only.
 * Nothing is executed here; the worker decides when to run a command.
 */
export type { ProjectCommands };

function present(dir: string, name: string): boolean {
  try {
    return existsSync(join(dir, name));
  } catch {
    return false;
  }
}

function readText(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

function readJson(path: string): any {
  try {
    return JSON.parse(readText(path));
  } catch {
    return null;
  }
}

function hasAny(dir: string, names: string[]): boolean {
  return names.some((name) => present(dir, name));
}

function rootEntries(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function detectPackageManager(dir: string): string {
  if (present(dir, 'pnpm-lock.yaml') || present(dir, 'pnpm-workspace.yaml')) return 'pnpm';
  if (present(dir, 'yarn.lock')) return 'yarn';
  if (present(dir, 'bun.lockb') || present(dir, 'bun.lock')) return 'bun';
  if (present(dir, 'package-lock.json') || present(dir, 'npm-shrinkwrap.json')) return 'npm';
  return 'npm';
}

function makefileTargets(dir: string): Set<string> {
  const out = new Set<string>();
  const body = readText(join(dir, 'Makefile')) + readText(join(dir, 'makefile')) + readText(join(dir, 'GNUmakefile'));
  for (const line of body.split('\n')) {
    const m = /^([A-Za-z0-9_.-]+)\s*:/.exec(line);
    if (m) out.add(m[1]);
  }
  return out;
}

function justTargets(dir: string): Set<string> {
  const out = new Set<string>();
  for (const file of ['justfile', 'Justfile', '.justfile']) {
    const body = readText(join(dir, file));
    for (const line of body.split('\n')) {
      const m = /^([A-Za-z0-9_-]+)\s*(?:[^:=]*)?:/.exec(line);
      if (m) out.add(m[1]);
    }
  }
  return out;
}

function anyFile(dir: string, pattern: RegExp): boolean {
  return rootEntries(dir).some((name) => {
    try {
      return statSync(join(dir, name)).isFile() && pattern.test(name);
    } catch {
      return false;
    }
  });
}

function hasDir(dir: string, name: string): boolean {
  try {
    return statSync(join(dir, name)).isDirectory();
  } catch {
    return false;
  }
}

export function detectCommands(dir: string): ProjectCommands {
  const out: ProjectCommands = { detectedAt: Date.now() };
  const set = (key: 'language' | 'packageManager' | 'install' | 'test' | 'build' | 'lint' | 'dev', value?: string) => {
    if (value && !out[key]) out[key] = value;
  };

  // ---- Node / Deno / Bun ----
  const pkg = present(dir, 'package.json') ? readJson(join(dir, 'package.json')) : null;
  if (pkg || present(dir, 'deno.json') || present(dir, 'deno.jsonc')) {
    set('language', present(dir, 'deno.json') || present(dir, 'deno.jsonc') ? 'deno' : 'javascript');
    if (pkg) {
      const pm = detectPackageManager(dir);
      set('packageManager', pm);
      const scripts: Record<string, string> = pkg?.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};
      const run = (name: string) => (pm === 'npm' ? `npm run ${name}` : `${pm} ${name}`);
      set('install', pm === 'yarn' ? 'yarn install' : `${pm} install`);
      if (scripts.test) set('test', pm === 'npm' ? 'npm test' : `${pm} test`);
      if (scripts.build) set('build', run('build'));
      if (scripts.lint) set('lint', run('lint'));
      if (scripts.dev) set('dev', run('dev'));
      else if (scripts.start) set('dev', run('start'));
      else if (scripts.serve) set('dev', run('serve'));

      const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
      if (!out.test && (deps.vitest || hasAny(dir, ['vitest.config.ts', 'vitest.config.js', 'vitest.config.mts']))) {
        set('test', pm === 'npm' ? 'npx vitest run' : `${pm} vitest run`);
      }
      if (!out.test && (deps.jest || hasAny(dir, ['jest.config.js', 'jest.config.ts', 'jest.config.cjs', 'jest.config.mjs']))) {
        set('test', pm === 'npm' ? 'npx jest --ci' : `${pm} jest --ci`);
      }
      if (!out.test && deps.playwright && hasDir(dir, 'tests')) {
        set('test', pm === 'npm' ? 'npx playwright test' : `${pm} exec playwright test`);
      }
      if (!out.lint && (deps.eslint || hasAny(dir, ['eslint.config.js', 'eslint.config.mjs', '.eslintrc', '.eslintrc.json', '.eslintrc.cjs']))) {
        set('lint', pm === 'npm' ? 'npx eslint .' : `${pm} exec eslint .`);
      }
      if (!out.build && present(dir, 'tsconfig.json') && deps.typescript) {
        set('build', pm === 'npm' ? 'npx tsc -p . --noEmit' : `${pm} exec tsc -p . --noEmit`);
      }
      if (!out.dev && (deps.vite || hasAny(dir, ['vite.config.ts', 'vite.config.js', 'vite.config.mts']))) {
        set('dev', pm === 'npm' ? 'npx vite' : `${pm} exec vite`);
      }
      if (!out.dev && (deps.next || present(dir, 'next.config.js') || present(dir, 'next.config.mjs') || present(dir, 'next.config.ts'))) {
        set('dev', pm === 'npm' ? 'npx next dev' : `${pm} exec next dev`);
      }
      if (!out.dev && (deps.astro || present(dir, 'astro.config.mjs'))) {
        set('dev', pm === 'npm' ? 'npx astro dev' : `${pm} exec astro dev`);
      }
    } else {
      set('packageManager', 'deno');
      if (present(dir, 'deno.json') || present(dir, 'deno.jsonc')) {
        set('test', 'deno test -A');
        set('lint', 'deno lint');
        set('dev', 'deno task dev');
      }
    }
  }

  // ---- Rust ----
  if (present(dir, 'Cargo.toml')) {
    set('language', 'rust');
    set('test', 'cargo test');
    set('build', 'cargo build');
    set('lint', present(dir, 'clippy.toml') ? 'cargo clippy -- -D warnings' : 'cargo clippy');
    set('dev', 'cargo run');
  }

  // ---- Go ----
  if (present(dir, 'go.mod')) {
    set('language', 'go');
    set('test', 'go test ./...');
    set('build', 'go build ./...');
    set('lint', 'go vet ./...');
    set('dev', 'go run .');
  }

  // ---- Python ----
  const pyManifest = hasAny(dir, ['pyproject.toml', 'requirements.txt', 'setup.py', 'setup.cfg', 'Pipfile']);
  if (pyManifest || anyFile(dir, /\.py$/)) {
    set('language', 'python');
    const pyproject = readText(join(dir, 'pyproject.toml'));
    const requirements = readText(join(dir, 'requirements.txt'));
    const pyDeps = `${pyproject}\n${requirements}`.toLowerCase();
    const hasTests = hasDir(dir, 'tests') || hasDir(dir, 'test') || anyFile(dir, /^test_.*\.py$/) || anyFile(dir, /.*_test\.py$/);
    if (hasTests) {
      if (pyDeps.includes('pytest') || pyproject.includes('[tool.pytest') || present(dir, 'pytest.ini') || present(dir, 'conftest.py')) {
        set('test', 'python3 -m pytest -q');
      } else {
        set('test', 'python3 -m unittest discover -q');
      }
    }
    set('build', 'python3 -m compileall -q .');
    if (pyproject.includes('[tool.ruff') || present(dir, '.ruff.toml') || present(dir, 'ruff.toml')) set('lint', 'ruff check .');
    else if (present(dir, '.flake8') || present(dir, 'setup.cfg')) set('lint', 'flake8');
    if (present(dir, 'manage.py')) set('dev', 'python3 manage.py runserver 8000');
    if (present(dir, 'requirements.txt')) set('install', 'python3 -m pip install -r requirements.txt');
  }

  // ---- Make / just fallbacks (also fill gaps in a mixed repo) ----
  const targets = makefileTargets(dir);
  if (targets.size) {
    if (targets.has('test') || targets.has('check')) set('test', targets.has('test') ? 'make test' : 'make check');
    if (targets.has('build')) set('build', 'make build');
    if (targets.has('lint')) set('lint', 'make lint');
    if (targets.has('dev')) set('dev', 'make dev');
    else if (targets.has('serve')) set('dev', 'make serve');
    else if (targets.has('run')) set('dev', 'make run');
  }
  const recipes = justTargets(dir);
  if (recipes.size) {
    if (recipes.has('test')) set('test', 'just test');
    if (recipes.has('build')) set('build', 'just build');
    if (recipes.has('lint')) set('lint', 'just lint');
    if (recipes.has('dev')) set('dev', 'just dev');
    else if (recipes.has('serve')) set('dev', 'just serve');
  }

  // ---- Ruby ----
  if (present(dir, 'Gemfile') || present(dir, 'Rakefile')) {
    set('language', 'ruby');
    if (hasDir(dir, 'spec')) set('test', 'bundle exec rspec');
    else if (present(dir, 'Rakefile')) set('test', 'bundle exec rake test');
    if (present(dir, 'bin/dev')) set('dev', 'bin/dev');
  }

  // ---- JVM ----
  if (present(dir, 'gradlew')) {
    set('language', 'java');
    set('test', './gradlew test');
    set('build', './gradlew build');
    if (!out.dev && (present(dir, 'build.gradle') || present(dir, 'build.gradle.kts'))) {
      const gradle = `${readText(join(dir, 'build.gradle'))}\n${readText(join(dir, 'build.gradle.kts'))}`;
      if (gradle.includes('spring-boot')) set('dev', './gradlew bootRun');
    }
  } else if (present(dir, 'pom.xml')) {
    set('language', 'java');
    set('test', present(dir, 'mvnw') ? './mvnw test' : 'mvn test');
    set('build', present(dir, 'mvnw') ? './mvnw package' : 'mvn package');
  }

  return out;
}
