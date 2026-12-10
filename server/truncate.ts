/**
 * Tool output used to be elided here — head, a saved copy on disk, a tail —
 * so a large read could not fill the context window. That ceiling is gone: the
 * model sees exactly what the tool produced. The window is the only bound now,
 * and a result too large for it fails the call rather than being hidden.
 */
export function truncateOutput(text: string): string {
  return String(text ?? '');
}
