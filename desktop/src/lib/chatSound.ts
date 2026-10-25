/** The little "Pip is done" chime. Web Audio keeps it dependency-free and
 *  instant; priming during the send gesture lets the context resume before the
 *  model finishes. */
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

/** Call at the start of a user gesture (sending a message). */
export function primeChatDoneSound(): void {
  const audio = context();
  if (!audio) return;
  if (audio.state === "suspended") void audio.resume().catch(() => {});
}

/** A soft three-note rise — noticeable without being a system alarm. */
export function playChatDoneSound(): void {
  const audio = context();
  if (!audio) return;

  const run = () => {
    const now = audio.currentTime + 0.02;
    const notes = [
      { hz: 659.25, at: 0 },
      { hz: 880.0, at: 0.075 },
      { hz: 1046.5, at: 0.15 },
    ];
    for (const note of notes) {
      const start = now + note.at;
      const end = start + 0.38;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      gain.connect(audio.destination);

      const osc = audio.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.hz, start);
      osc.connect(gain);
      osc.start(start);
      osc.stop(end + 0.02);
    }
  };

  if (audio.state === "suspended") {
    void audio.resume().then(run).catch(() => {});
  } else {
    run();
  }
}
