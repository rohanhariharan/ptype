/**
 * The app's own sound palette. Every sound is synthesised with Web Audio, so
 * there is nothing to bundle, nothing to decode, and no latency before the
 * first play. A sound is a short list of voices: a waveform, a pitch (with an
 * optional glide), where it starts, how long it lasts and how loud it is.
 */

export type SoundTone = "bright" | "plain" | "heavy";

interface Voice {
  type: OscillatorType;
  hz: number;
  /** Glide target, when the note should move. */
  to?: number;
  /** Seconds from the start of the sound. */
  at: number;
  dur: number;
  gain: number;
}

export interface Sound {
  id: string;
  name: string;
  tone: SoundTone;
  voices: Voice[];
}

const NOTE = {
  c5: 523.25,
  e5: 659.25,
  g5: 783.99,
  a5: 880,
  b5: 987.77,
  c6: 1046.5,
  e6: 1318.51,
  g6: 1567.98,
} as const;

/** Bright, rising: good news. */
const BRIGHT: Sound[] = [
  {
    id: "chirp-1",
    name: "Chirp 1",
    tone: "bright",
    voices: [
      { type: "sine", hz: NOTE.a5, to: NOTE.e6, at: 0, dur: 0.11, gain: 0.05 },
    ],
  },
  {
    id: "chirp-2",
    name: "Chirp 2",
    tone: "bright",
    voices: [
      { type: "sine", hz: NOTE.e5, at: 0, dur: 0.09, gain: 0.045 },
      { type: "sine", hz: NOTE.a5, at: 0.085, dur: 0.12, gain: 0.045 },
    ],
  },
  {
    id: "chirp-3",
    name: "Chirp 3",
    tone: "bright",
    voices: [
      { type: "sine", hz: NOTE.e5, at: 0, dur: 0.07, gain: 0.04 },
      { type: "sine", hz: NOTE.g5, at: 0.065, dur: 0.07, gain: 0.04 },
      { type: "sine", hz: NOTE.c6, at: 0.13, dur: 0.13, gain: 0.04 },
    ],
  },
  {
    id: "coin",
    name: "Coin",
    tone: "bright",
    voices: [
      { type: "square", hz: NOTE.c6, at: 0, dur: 0.055, gain: 0.028 },
      { type: "square", hz: NOTE.g6, at: 0.055, dur: 0.16, gain: 0.026 },
    ],
  },
  {
    id: "glass",
    name: "Glass",
    tone: "bright",
    voices: [
      { type: "sine", hz: NOTE.e6, at: 0, dur: 0.5, gain: 0.035 },
      { type: "sine", hz: NOTE.g6, at: 0.03, dur: 0.45, gain: 0.022 },
    ],
  },
  {
    id: "rise",
    name: "Rise",
    tone: "bright",
    voices: [
      { type: "triangle", hz: NOTE.c5, to: NOTE.c6, at: 0, dur: 0.42, gain: 0.04 },
    ],
  },
];

/** Neutral: a plain signal. Usable either way. */
const PLAIN: Sound[] = [
  {
    id: "beep-1",
    name: "Beep 1",
    tone: "plain",
    voices: [{ type: "sine", hz: NOTE.a5, at: 0, dur: 0.1, gain: 0.05 }],
  },
  {
    id: "beep-2",
    name: "Beep 2",
    tone: "plain",
    voices: [
      { type: "sine", hz: NOTE.e5, at: 0, dur: 0.085, gain: 0.05 },
      { type: "sine", hz: NOTE.a5, at: 0.11, dur: 0.1, gain: 0.05 },
    ],
  },
  {
    id: "beep-3",
    name: "Beep 3",
    tone: "plain",
    voices: [
      { type: "square", hz: NOTE.a5, at: 0, dur: 0.06, gain: 0.03 },
      { type: "square", hz: NOTE.a5, at: 0.1, dur: 0.06, gain: 0.03 },
      { type: "square", hz: NOTE.a5, at: 0.2, dur: 0.06, gain: 0.03 },
    ],
  },
];

/** Low and falling: bad news. */
const HEAVY: Sound[] = [
  {
    id: "blare-1",
    name: "Blare 1",
    tone: "heavy",
    voices: [
      { type: "sawtooth", hz: 220, to: 150, at: 0, dur: 0.34, gain: 0.032 },
    ],
  },
  {
    id: "blare-2",
    name: "Blare 2",
    tone: "heavy",
    voices: [
      { type: "sawtooth", hz: 300, at: 0, dur: 0.13, gain: 0.03 },
      { type: "sawtooth", hz: 200, at: 0.14, dur: 0.2, gain: 0.03 },
    ],
  },
  {
    id: "blare-3",
    name: "Blare 3",
    tone: "heavy",
    voices: [
      { type: "square", hz: 150, at: 0, dur: 0.2, gain: 0.032 },
      { type: "square", hz: 150, at: 0.24, dur: 0.24, gain: 0.03 },
    ],
  },
  {
    id: "drop",
    name: "Drop",
    tone: "heavy",
    voices: [{ type: "triangle", hz: 440, to: 160, at: 0, dur: 0.3, gain: 0.045 }],
  },
  {
    id: "thud",
    name: "Thud",
    tone: "heavy",
    voices: [
      { type: "sine", hz: 120, to: 60, at: 0, dur: 0.22, gain: 0.07 },
      { type: "triangle", hz: 80, at: 0.01, dur: 0.18, gain: 0.04 },
    ],
  },
];

export const SOUNDS: Sound[] = [...BRIGHT, ...PLAIN, ...HEAVY];

/** What a success picker offers: everything that isn't a warning tone. */
export const SUCCESS_SOUNDS = SOUNDS.filter((s) => s.tone !== "heavy");
/** What a failure picker offers: everything that isn't celebratory. */
export const FAILURE_SOUNDS = SOUNDS.filter((s) => s.tone !== "bright");

export const DEFAULT_SUCCESS_SOUND = "chirp-2";
export const DEFAULT_FAILURE_SOUND = "blare-1";

export function soundById(id: string): Sound | undefined {
  return SOUNDS.find((s) => s.id === id);
}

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

/** Call inside a user gesture so the context is running before it is needed. */
export function primeSound(): void {
  try {
    const audio = context();
    if (audio?.state === "suspended") void audio.resume().catch(() => {});
  } catch {
    /* audio unavailable */
  }
}

/** Play one sound by id. Silent when the id is unknown or audio is unavailable. */
export function playSound(id: string): void {
  const sound = soundById(id);
  if (!sound) return;
  let audio: AudioContext | null = null;
  try {
    audio = context();
  } catch {
    return;
  }
  if (!audio) return;

  const run = () => {
    if (!audio) return;
    try {
      const t0 = audio.currentTime + 0.02;
      for (const voice of sound.voices) {
        const start = t0 + voice.at;
        const end = start + voice.dur;
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(voice.gain, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        gain.connect(audio.destination);

        const osc = audio.createOscillator();
        osc.type = voice.type;
        osc.frequency.setValueAtTime(voice.hz, start);
        if (voice.to) osc.frequency.exponentialRampToValueAtTime(voice.to, end);
        osc.connect(gain);
        osc.start(start);
        osc.stop(end + 0.02);
      }
    } catch {
      /* audio unavailable */
    }
  };

  try {
    if (audio.state === "suspended") void audio.resume().then(run).catch(() => {});
    else run();
  } catch {
    /* audio unavailable */
  }
}

// ---- what is chosen --------------------------------------------------------

const SUCCESS_KEY = "typecode.sound.success";
const FAILURE_KEY = "typecode.sound.failure";

export function chosenSuccessSound(): string {
  const saved = localStorage.getItem(SUCCESS_KEY);
  return saved && soundById(saved) ? saved : DEFAULT_SUCCESS_SOUND;
}

export function chosenFailureSound(): string {
  const saved = localStorage.getItem(FAILURE_KEY);
  return saved && soundById(saved) ? saved : DEFAULT_FAILURE_SOUND;
}

export function setSuccessSound(id: string): void {
  localStorage.setItem(SUCCESS_KEY, id);
  window.dispatchEvent(new Event("typecode:sounds"));
}

export function setFailureSound(id: string): void {
  localStorage.setItem(FAILURE_KEY, id);
  window.dispatchEvent(new Event("typecode:sounds"));
}

/** A finished turn, a passing run. */
export function playSuccessSound(): void {
  playSound(chosenSuccessSound());
}

/** A failed turn, a rejected permission, a broken command. */
export function playFailureSound(): void {
  playSound(chosenFailureSound());
}
