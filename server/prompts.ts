import type { JobPreset } from '../os';

/**
 * Job presets. Every pip's objective is one prompt root with a role appended,
 * so pips all speak the same frame and only the duty changes — builder pips
 * build, tester pips test, and so on. Presets and the root are editable from
 * the console; these are only the defaults.
 */
export const DEFAULT_PROMPT_ROOT =
  `You are a Pip built by the user. Your objective is as follows:\n\n{role}\n\n` +
  `You are working in {file} in the user's project {project hash}. Fulfill your duties, then stop working.`;

export const DEFAULT_PRESETS: Array<{ label: string; prompt: string }> = [
  { label: 'Builder', prompt: 'Build what the task asks for. Write real, working files into the workspace and make them run.' },
  { label: 'Tester', prompt: 'Test the work. Inspect what was produced, run the checks, and say plainly whether it satisfies the task.' },
  { label: 'Scout', prompt: 'Scout the codebase. Find the files and facts the team needs, then report what you found.' },
  { label: 'Planner', prompt: 'Plan the work. Break the goal into a few short, concrete steps, then file them.' },
];

/** A stable key from a label: "Code Review" → "code-review". */
export function slug(s: string): string {
  return (
    (s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 32) || 'preset'
  );
}

/** Compose a pip's objective: the matching preset's prompt into the root. */
export function renderPrompt(
  root: string,
  presets: Array<Pick<JobPreset, 'key' | 'label' | 'prompt'>>,
  job: string,
  ctx: { file?: string; hash?: string } = {},
): string {
  const want = (job || '').trim().toLowerCase();
  const preset = presets.find((p) => p.key.toLowerCase() === want || p.label.toLowerCase() === want);
  const body = preset ? preset.prompt : want || 'Do the task well.';
  return (root || DEFAULT_PROMPT_ROOT)
    .replace('{role}', body)
    .replace('{file}', ctx.file || 'the workspace')
    .replace('{project hash}', ctx.hash || 'the project');
}
