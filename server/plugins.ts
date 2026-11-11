/**
 * Plugins. A plugin is a small, declarative capability pack: a job role a
 * can take on, plus extra working guidance the agent follows while it runs.
 * Nothing is executed and nothing leaves the box — a plugin only shapes how a
 * preset works, which is exactly what "Plugin support" buys on the paid tiers.
 *
 * The curated catalog below is the marketplace. Installing one records it in
 * the ledger; enabling it feeds its role into the preset pool and its guidance into
 * the worker prompt.
 */
export type PluginCategory =
  | 'build'
  | 'quality'
  | 'docs'
  | 'git'
  | 'data'
  | 'integration'
  | 'product';

export interface CatalogPlugin {
  id: string;
  name: string;
  /** A short monospace mark shown in the plugin's tile. */
  mark: string;
  version: string;
  author: string;
  category: PluginCategory;
  description: string;
  /** One-line job role appended into the prompt root when a preset takes it on. */
  preset: string;
  /** Extra instruction merged into the agent's worker prompt while enabled. */
  guidance: string;
}

export interface Plugin extends CatalogPlugin {
  source: string;
  enabled: boolean;
  installed_at: number;
}

export const CATALOG: CatalogPlugin[] = [
  {
    id: 'engineer',
    name: 'Engineer',
    mark: 'eng',
    version: '1.2.0',
    author: 'ptype',
    category: 'build',
    description: 'Ship the real implementation: complete, working, with edge cases handled and clear names.',
    preset:
      'Engineer production software. Write the real implementation the task calls for — complete and working, with edge cases handled and clear names.',
    guidance:
      'Work as an engineer: prefer small, complete files that actually run; handle errors and edge cases; never leave TODOs, stubs or placeholder logic behind.',
  },
  {
    id: 'test-author',
    name: 'Test Author',
    mark: 'tst',
    version: '1.1.0',
    author: 'ptype',
    category: 'quality',
    description: 'Write a failing test that captures the task, then make it pass.',
    preset:
      'Author tests first. Write a failing test that captures the task exactly, then change the code until it passes.',
    guidance:
      'Write a real test file and a runnable test command before the implementation; finish only when the test passes.',
  },
  {
    id: 'refactorer',
    name: 'Refactorer',
    mark: 'ref',
    version: '1.0.3',
    author: 'ptype',
    category: 'quality',
    description: 'Restructure in small, safe steps, keeping the work green at every step.',
    preset: 'Refactor in small, safe steps, keeping the work green at every step.',
    guidance:
      'Refactor one thing at a time: make the change, run the checks, keep behaviour identical, then move on.',
  },
  {
    id: 'perf-hunter',
    name: 'Performance Hunter',
    mark: 'perf',
    version: '1.0.0',
    author: 'ptype',
    category: 'quality',
    description: 'Measure first, fix the bottleneck, then re-measure and report before/after.',
    preset: 'Find and fix the slow path: measure first, then optimise the bottleneck and measure again.',
    guidance:
      'Measure before you optimise — time it or count iterations; make one targeted change; show the before/after numbers.',
  },
  {
    id: 'docs-writer',
    name: 'Docs Writer',
    mark: 'doc',
    version: '1.3.1',
    author: 'ptype',
    category: 'docs',
    description: 'Write the README, usage notes and the comments that earn their place.',
    preset:
      'Write the documentation the project is missing: a README, usage notes, and inline comments only where they earn their place.',
    guidance:
      'Write a README with what / why / how and a short usage example; document public functions in one line each.',
  },
  {
    id: 'changelog',
    name: 'Changelog Keeper',
    mark: 'chg',
    version: '1.0.2',
    author: 'ptype',
    category: 'docs',
    description: 'Keep a CHANGELOG.md that records what changed, in plain language, newest first.',
    preset: 'Keep a CHANGELOG.md that records what changed, in plain language, newest first.',
    guidance: 'Maintain CHANGELOG.md in Keep a Changelog style: add an entry for the work you do, newest first.',
  },
  {
    id: 'git-steward',
    name: 'Git Steward',
    mark: 'git',
    version: '1.1.4',
    author: 'ptype',
    category: 'git',
    description: 'Conventional, scoped commit messages and focused, one-concern changes.',
    preset: 'Keep the history clean: conventional, scoped commit messages and focused, one-concern changes.',
    guidance:
      'Use Conventional Commits — feat / fix / docs / refactor / test / chore, with a scope — and keep one concern per commit.',
  },
  {
    id: 'data-wrangler',
    name: 'Data Wrangler',
    mark: 'csv',
    version: '1.0.1',
    author: 'ptype',
    category: 'data',
    description: 'Read, transform and write CSV/JSON with node or python, then verify the result.',
    preset: 'Wrangle data with node or python: read, transform and write CSV/JSON, then verify the result.',
    guidance:
      'For data work, write a small script that reads the input, transforms it, writes the output, prints a summary and checks the row counts.',
  },
  {
    id: 'sql-architect',
    name: 'SQL Architect',
    mark: 'sql',
    version: '1.0.0',
    author: 'ptype',
    category: 'data',
    description: 'Normalised schema, clear keys, and migrations you can actually run.',
    preset: 'Design the schema and the queries: normalised tables, clear keys, and migrations you can run.',
    guidance:
      'For SQL work, write schema.sql plus seed/query files where useful; explain each table and index in one line.',
  },
  {
    id: 'api-scout',
    name: 'API Scout',
    mark: 'api',
    version: '1.2.0',
    author: 'ptype',
    category: 'integration',
    description: 'Map entry points and data flow before touching integration code.',
    preset: 'Scout the codebase and map how it is wired: entry points, data flow, and the seams to integrate at.',
    guidance:
      'Before changing integration code, read the relevant files and list the exact entry points, types and calls you will use.',
  },
  {
    id: 'webcraft',
    name: 'Webcraft',
    mark: 'web',
    version: '1.1.0',
    author: 'ptype',
    category: 'build',
    description: 'Semantic HTML and real CSS — no framework unless the task needs one.',
    preset: 'Build the web surface: semantic HTML, real CSS, no framework unless the task calls for one.',
    guidance:
      'For UI work, write accessible semantic HTML and plain CSS; keep it responsive and confirm it opens cleanly.',
  },
  {
    id: 'localiser',
    name: 'Localiser',
    mark: 'i18n',
    version: '1.0.0',
    author: 'ptype',
    category: 'product',
    description: 'Extract user-facing strings into a messages file and keep locales in sync.',
    preset: 'Extract user-facing strings into a messages file and keep every locale in sync.',
    guidance:
      'Move user-facing strings into a messages JSON, reference them by key, and note any translations that are missing.',
  },
];

export function catalogEntry(id: string): CatalogPlugin | undefined {
  return CATALOG.find((p) => p.id === id);
}
