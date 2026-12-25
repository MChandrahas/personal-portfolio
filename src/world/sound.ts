// Every sound is made here, live. There are no audio files.
let ctx: AudioContext | null = null, out: GainNode, noise: AudioBuffer;
export let muted = localStorage.getItem('muted') === '1';
export const setMuted = (m: boolean) => { muted = m; localStorage.setItem('muted', m ? '1' : '0'); if (ctx) out.gain.value = m ? 0 : 0.5; };
/** Browsers only allow sound after a click, tap or key press. */
export function wake() {
  if (!ctx) {
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5;
    const c = ctx.createDynamicsCompressor(); out.connect(c).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}
const ready = () => ctx && ctx.state === 'running' && !muted;
const env = (at: number, a: number, peak: number, len: number) => { const g = ctx!.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + len); g.connect(out); return g; };
export function note(f: number, len = 0.25, vol = 0.12, type: OscillatorType = 'triangle', delay = 0) {
  if (!ready()) return; const at = ctx!.currentTime + delay, o = ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f * 1.02, at); o.frequency.exponentialRampToValueAtTime(f, at + 0.04); o.connect(env(at, 0.008, vol, len)); o.start(at); o.stop(at + len);
}
export function puff(f = 900, len = 0.12, vol = 0.12, delay = 0) {
  if (!ready()) return; const at = ctx!.currentTime + delay, n = ctx!.createBufferSource(), b = ctx!.createBiquadFilter(); n.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 0.8; n.connect(b).connect(env(at, 0.01, vol, len)); n.start(at, Math.random() * 0.5, len);
}
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19]; let step = 0;
export const hop = () => { step = Math.max(0, Math.min(8, step + Math.floor(Math.random() * 5) - 2)); note(196 * 2 ** (SCALE[step] / 12), 0.22, 0.07); puff(420, 0.06, 0.05); };
export const chime = (n = 3, base = 392) => { for (let i = 0; i < n; i++) note(base * 2 ** (SCALE[i * 2 % 9] / 12), 0.5, 0.1, 'sine', i * 0.09); };
export const bell = () => { for (const [k, v] of [[1, 0.2], [2.01, 0.12], [2.76, 0.08], [5.4, 0.04]]) note(220 * k, 1.8 / Math.sqrt(k), v, 'sine'); };
/** A voice: a buzzing throat through three vowel-shaped filters, with a breath before each "ha". */
export function laugh(size = 1) {
  if (!ready()) return;
  const n = Math.round(3 + size * 5), at0 = ctx!.currentTime + 0.02;
  for (let i = 0; i < n; i++) {
    const at = at0 + i * (0.17 + i * 0.006), f = (150 - size * 45) * (1.35 - i * 0.055) * (1 + Math.random() * 0.04), len = 0.15;
    puff(1500, 0.07, 0.1 * size + 0.03, at - ctx!.currentTime - 0.02);
    const o = ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.18, at); o.frequency.exponentialRampToValueAtTime(f * 0.86, at + len);
    for (const [hz, q, v] of [[720, 6, 0.5], [1180, 8, 0.28], [2500, 9, 0.1]]) { const b = ctx!.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = hz * (1.1 - size * 0.18); b.Q.value = q; o.connect(b).connect(env(at, 0.02, v * (0.5 + size * 0.7), len)); }
    o.start(at); o.stop(at + len);
  }
}
export const sneeze = () => { puff(700, 0.5, 0.12); puff(2200, 0.35, 0.5, 0.55); note(90, 0.3, 0.3, 'sawtooth', 0.55); };
export const thud = () => { note(62, 0.3, 0.35, 'sine'); puff(200, 0.18, 0.2); };
export const paper = () => { for (let i = 0; i < 9; i++) puff(2600 + (i % 2) * 900, 0.04, 0.1, i * 0.055); };
