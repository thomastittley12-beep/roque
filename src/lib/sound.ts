import { settings } from './state';

/** Petits sons fabriqués par le navigateur : aucun fichier à télécharger. */
let ctx: AudioContext | undefined;
const audio = (): AudioContext | undefined => {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return undefined; }
};
// iOS n'autorise le son qu'après un premier toucher.
addEventListener('pointerdown', () => { if (settings().sounds) audio(); }, { once: true });

function knock(c: AudioContext, at: number, freq: number, gain: number, len: number) {
  const n = Math.floor(c.sampleRate * len);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 2.2;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(at);
}
function tone(c: AudioContext, at: number, freq: number, gain: number, len: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + len + 0.02);
}

export type Sound = 'coup' | 'prise' | 'echec' | 'roque' | 'bon' | 'rate' | 'fini' | 'tic';
export function play(s: Sound): void {
  if (!settings().sounds) return;
  const c = audio();
  if (!c) return;
  const t = c.currentTime + 0.005;
  if (s === 'coup') knock(c, t, 900, 1.6, 0.09);
  else if (s === 'prise') { knock(c, t, 700, 1.9, 0.1); knock(c, t + 0.035, 1500, 1.2, 0.06); }
  else if (s === 'roque') { knock(c, t, 900, 1.5, 0.09); knock(c, t + 0.11, 800, 1.6, 0.1); }
  else if (s === 'echec') { knock(c, t, 900, 1.6, 0.09); tone(c, t + 0.02, 740, 0.09, 0.16, 'triangle'); }
  else if (s === 'bon') { tone(c, t, 660, 0.1, 0.16, 'triangle'); tone(c, t + 0.09, 990, 0.1, 0.24, 'triangle'); }
  else if (s === 'rate') { tone(c, t, 220, 0.12, 0.2, 'triangle'); tone(c, t + 0.1, 165, 0.12, 0.28, 'triangle'); }
  else if (s === 'fini') { [523, 659, 784].forEach((f, i) => tone(c, t + i * 0.1, f, 0.09, 0.35, 'triangle')); }
  else tone(c, t, 1200, 0.03, 0.05);
}
export const moveSound = (san: string): Sound =>
  san.includes('+') || san.includes('#') ? 'echec' : san.startsWith('O-O') ? 'roque' : san.includes('x') ? 'prise' : 'coup';
