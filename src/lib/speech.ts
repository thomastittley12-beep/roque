import { speakSan } from './chess/french';
import { settings } from './state';

let voice: SpeechSynthesisVoice | undefined;
function pickVoice() {
  const all = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('fr'));
  voice = all.find((v) => v.lang === 'fr-CA') ?? all.find((v) => v.lang === 'fr-FR') ?? all[0];
}
if (typeof speechSynthesis !== 'undefined') {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

const FIGURES: Record<string, string> = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', R: 'K', D: 'Q', T: 'R', F: 'B', C: 'N' };
/** Rend un texte lisible à voix haute : « ♘xe5 » devient « cavalier prend e5 ». */
export function speakable(text: string): string {
  return text
    .replace(/\uFE0E/g, '')
    .replace(/([♔♕♖♗♘]|\b[RDTFC](?=[a-h1-8]?x?[a-h][1-8]))?([a-h1-8]{0,2}x?[a-h][1-8])(=[♕♖♗♘DTFCQRBN])?([+#])?/g, (m, p, rest, promo, end) => {
      if (!p && !rest.includes('x') && !promo && !end) return m;
      const pr = promo ? `=${FIGURES[promo[1]] ?? promo[1]}` : '';
      return speakSan(`${p ? FIGURES[p] ?? '' : ''}${rest}${pr}${end ?? ''}`);
    });
}

export function say(text: string): void {
  if (!settings().voice || typeof speechSynthesis === 'undefined') return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(speakable(text));
  u.lang = voice?.lang ?? 'fr-CA';
  if (voice) u.voice = voice;
  u.rate = 1.03;
  speechSynthesis.speak(u);
}
export const hush = (): void => { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); };
