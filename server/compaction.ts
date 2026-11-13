/**
 * Compaction — not implemented yet, and deliberately dangling.
 *
 * The design, for when this is picked up:
 *
 *   1. Trigger at 80% of the model's window, from `contextLength()`, so one rule
 *      fits a 32k local model and a 1M hosted one.
 *   2. Summarise the older conversation in one model call, with the same system
 *      prefix so the prompt cache covers it. The summary is structured for a
 *      handoff: objective, decisions, completed, in progress, blockers,
 *      relevant files — the shape another agent could resume from.
 *   3. Send `[summary][last ~15k tokens verbatim][new turns]`. The recent tail
 *      stays literal: a summary that forgets the file you are editing is worse
 *      than no summary.
 *   4. Store `summary` and `summary_upto` on the chat so a restart resumes
 *      compacted instead of re-sending history.
 *   5. Show it: an "earlier work summarised" divider in the transcript, and the
 *      context dial drops to the new size.
 *   6. The full transcript stays on disk and searchable. Compaction is lossy in
 *      what is sent, never in what is kept.
 *
 * Also worth allowing mid-turn compaction at a safe point (between tool calls)
 * when a single turn passes the threshold — but that is the second version.
 */

export interface CompactionResult {
  summary: string;
  /** Messages replaced by the summary. */
  replaced: number;
  /** Tokens kept verbatim after the summary. */
  kept: number;
}

export interface CompactionOptions {
  /** Recent conversation kept word-for-word, in tokens. */
  keepTokens?: number;
  /** Fraction of the window kept free, e.g. 0.15. */
  buffer?: number;
}

export async function compact(
  _messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  _options: CompactionOptions = {},
): Promise<CompactionResult> {
  throw new Error('compact() is not implemented yet');
}
