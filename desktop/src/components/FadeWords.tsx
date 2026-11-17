/**
 * The answer while it is being written: words appear one at a time, each with a
 * short fade. No caret, no sweep, no shimmer — the text itself is the motion.
 *
 * Spans are keyed by position, so a word that is already on screen never
 * replays its animation; only the newly arrived words fade. Whitespace stays as
 * plain text so line breaks and indentation survive until Markdown takes over.
 */
export default function FadeWords({ text }: { text: string }) {
  const parts = text.split(/(\s+)/);
  return (
    <span className="fade-words">
      {parts.map((part, i) =>
        !part || /^\s+$/.test(part) ? (
          part
        ) : (
          <span className="fade-word" key={i}>
            {part}
          </span>
        ),
      )}
    </span>
  );
}
