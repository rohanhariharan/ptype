/** A single, engine-enforced pause switch for all work in the local console.
 *  It is in-memory on purpose: a restart should never leave the engine stuck
 *  paused. */
let paused = false;
let changedAt = 0;

export function isPaused(): boolean {
  return paused;
}

export function pausedAt(): number {
  return changedAt;
}

export function setPaused(next: boolean): boolean {
  if (paused !== next) {
    paused = next;
    changedAt = Date.now();
  }
  return paused;
}
