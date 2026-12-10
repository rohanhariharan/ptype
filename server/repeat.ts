/**
 * Small models occasionally lock onto one sentence and repeat it until the
 * token ceiling. The stream is the only place to catch that: by the time the
 * reply ends, the person has already read the same line nine times.
 */

const MIN_UNIT = 12;

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .trim();
}

/** Split into sentence-ish pieces, keeping order and nothing else. */
function pieces(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map(normalise)
    .filter(Boolean);
}

/**
 * True when the tail is the same one or two sentences over and over. Three
 * repetitions is enough: a model that says something twice may be emphasising
 * it, one that says it four times has lost the thread.
 */
export function isLooping(text: string): boolean {
  const parts = pieces(text);
  // Anywhere in the reply, not only at its tail: a model that locks onto a
  // sentence and then recovers with one closing paragraph otherwise passes.
  for (const period of [1, 2]) {
    for (let i = 0; i + period * 4 <= parts.length; i++) {
      let same = true;
      for (let k = 0; k < period * 4; k++) {
        if (parts[i + k] !== parts[i + (k % period)]) {
          same = false;
          break;
        }
      }
      if (same && parts.slice(i, i + period).join(' ').length >= MIN_UNIT) return true;
    }
  }
  for (const period of [1, 2]) {
    if (parts.length < period * 3) continue;
    const tail = parts.slice(-period * 3);
    let same = true;
    for (let i = 0; i < tail.length; i++) {
      if (tail[i] !== tail[i % period]) {
        same = false;
        break;
      }
    }
    if (same && tail.slice(0, period).join(' ').length >= MIN_UNIT) return true;
  }
  return false;
}

/** Collapse runs of identical sentences so a finished reply reads once. */
export function collapseRepeats(text: string): string {
  return text
    .split(/\n{2,}/)
    .map(collapseBlock)
    .filter((block, i, all) => i === 0 || normalise(block) !== normalise(all[i - 1]))
    .join('\n\n');
}

/**
 * Keep the first pass of any unit that keeps coming back. "Understood. What is
 * the next step?" is two sentences, so a run of it has period 2 — checking
 * single sentences alone would never see it.
 */
function collapseBlock(block: string): string {
  const sentences = block.match(/[^.!?\n]+[.!?]*\s*/g) ?? [block];
  const key = (s: string) => normalise(s);
  const out: string[] = [];
  let i = 0;
  while (i < sentences.length) {
    let skipped = false;
    for (const period of [2, 1]) {
      if (i - period < 0) continue;
      const unit = sentences.slice(i - period, i);
      let j = i;
      let repeats = 0;
      while (
        j + period <= sentences.length &&
        unit.every((sentence, k) => key(sentences[j + k]) === key(sentence))
      ) {
        repeats += 1;
        j += period;
      }
      if (repeats >= 2) {
        i = j;
        skipped = true;
        break;
      }
    }
    if (!skipped) {
      out.push(sentences[i]);
      i += 1;
    }
  }
  return out.join('').trimEnd();
}
