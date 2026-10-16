/** Prompt composition — mirrored from server/prompts.ts so the console can
 *  preview the objective a pip will run with. Presets and the root are stored
 *  in the engine and editable under Manage Pips → Job Presets. */
export const DEFAULT_PROMPT_ROOT =
  "You are a Pip built by the user. Your objective is as follows:\n\n{role}\n\n" +
  "You are working in {file} in the user's project {project hash}. Fulfill your duties, then stop working.";

export interface JobPresetLike {
  key: string;
  label: string;
  prompt: string;
}

/** Render a pip's objective: the matching preset body into the root. */
export function renderPrompt(
  root: string,
  presets: JobPresetLike[],
  job: string,
  ctx: { file?: string; hash?: string } = {},
): string {
  const want = (job || "").trim().toLowerCase();
  const preset = presets.find((p) => p.key.toLowerCase() === want || p.label.toLowerCase() === want);
  const body = preset ? preset.prompt : want || "Do the task well.";
  return (root || DEFAULT_PROMPT_ROOT)
    .replace("{role}", body)
    .replace("{file}", ctx.file ?? "{file}")
    .replace("{project hash}", ctx.hash ?? "{project hash}");
}
