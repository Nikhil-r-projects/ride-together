import { getSettings } from "./settings";

let audio: AudioContext | null = null;

function tone(freq: number, startAt: number, dur: number, gain = 0.25) {
  if (!audio) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = "square";
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, startAt);
  g.gain.linearRampToValueAtTime(gain, startAt + 0.01);
  g.gain.linearRampToValueAtTime(0, startAt + dur);
  o.connect(g).connect(audio.destination);
  o.start(startAt);
  o.stop(startAt + dur + 0.02);
}

/** Browsers only allow audio after a tap — call this from any button press. */
export function unlockAudio() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!audio && Ctx) audio = new Ctx();
    if (audio?.state === "suspended") void audio.resume();
  } catch { /* no audio */ }
}

const PATTERNS = {
  sos: { vibrate: [400, 120, 400, 120, 400], tones: [[880, 0, 0.18], [660, 0.22, 0.18], [880, 0.44, 0.18], [660, 0.66, 0.18]] },
  wait: { vibrate: [200, 100, 200], tones: [[660, 0, 0.15], [880, 0.2, 0.15]] },
  speed: { vibrate: [120, 80, 120], tones: [[1200, 0, 0.08], [1200, 0.14, 0.08]] },
  message: { vibrate: [60], tones: [[990, 0, 0.06]] },
} as const;

export function alertFeedback(kind: keyof typeof PATTERNS) {
  const s = getSettings();
  const p = PATTERNS[kind];
  if (s.alertVibrate) {
    try { navigator.vibrate?.(p.vibrate as unknown as number[]); } catch { /* unsupported */ }
  }
  if (s.alertSound && audio && audio.state === "running") {
    const t0 = audio.currentTime + 0.01;
    for (const [f, at, d] of p.tones) tone(f, t0 + at, d, kind === "message" ? 0.1 : 0.25);
  }
}
