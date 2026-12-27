/** Synthesized in the browser: a wooden knock by default, seven melodic voices, and mute. No audio files. */
export const VOICES = ["Wood", "Marimba", "Kalimba", "Glass", "Bell", "Pluck", "Flute", "Organ"] as const;
export type Voice = (typeof VOICES)[number];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
let ctx: AudioContext | null = null, out: GainNode | null = null;
export const audioState = () => ctx?.state ?? "none";

function start() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
function tone(c: AudioContext, type: OscillatorType, f: number, gain: number, attack: number, decay: number, when: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  o.connect(g).connect(out!); o.start(when); o.stop(when + attack + decay + 0.02);
}
function knock(c: AudioContext, when: number, pitch: number, soft: boolean) {
  const n = Math.floor(c.sampleRate * 0.05), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.12));
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; f.type = "bandpass"; f.frequency.value = 900 * pitch; f.Q.value = 3; g.gain.value = soft ? 0.5 : 1.1;
  s.connect(f).connect(g).connect(out!); s.start(when);
  tone(c, "sine", 210 * pitch, soft ? 0.25 : 0.5, 0.002, 0.09, when);
}
export function play(voice: Voice, note: number, kind: "lay" | "lift" | "miss" | "win" = "lay") {
  const c = start();
  if (!c) return;
  const t = c.currentTime + 0.005;
  if (kind === "win") { [0, 2, 4, 7].forEach((n, i) => voiceNote(c, voice, n, t + i * 0.09)); return; }
  if (kind === "miss") { tone(c, "triangle", 130, 0.25, 0.005, 0.14, t); return; }
  voiceNote(c, voice, note, t, kind === "lift");
}
function voiceNote(c: AudioContext, voice: Voice, note: number, t: number, lift = false) {
  const i = ((note % SCALE.length) + SCALE.length) % SCALE.length, f = 261.63 * 2 ** ((SCALE[i]! - (lift ? 12 : 0)) / 12);
  switch (voice) {
    case "Wood": knock(c, t, 0.85 + i * 0.05, lift); if (!lift) knock(c, t + 0.045, 1.25 + i * 0.05, true); break;
    case "Marimba": tone(c, "sine", f, 0.5, 0.003, 0.45, t); tone(c, "sine", f * 4, 0.12, 0.002, 0.1, t); break;
    case "Kalimba": tone(c, "triangle", f * 2, 0.32, 0.003, 0.6, t); tone(c, "sine", f * 5.4, 0.06, 0.002, 0.12, t); break;
    case "Glass": tone(c, "sine", f * 2, 0.25, 0.02, 1.1, t); tone(c, "sine", f * 4.02, 0.08, 0.02, 0.8, t); break;
    case "Bell": tone(c, "sine", f * 2, 0.28, 0.003, 1.3, t); tone(c, "sine", f * 5.52, 0.1, 0.002, 0.5, t); tone(c, "sine", f * 8.1, 0.04, 0.002, 0.25, t); break;
    case "Pluck": tone(c, "sawtooth", f, 0.12, 0.002, 0.22, t); tone(c, "triangle", f, 0.25, 0.002, 0.35, t); break;
    case "Flute": tone(c, "sine", f * 2, 0.3, 0.06, 0.4, t); tone(c, "triangle", f * 2.003, 0.08, 0.08, 0.35, t); break;
    case "Organ": [1, 2, 3, 4].forEach((k, j) => tone(c, "sine", f * k, 0.18 / (j + 1), 0.02, 0.45, t)); break;
  }
}
