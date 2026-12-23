import type { Color } from '../chess/core';
import { winProb, type Score } from './score';

/** Précision d'un coup, formule publiée par Lichess (chances de gain en %). */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (winBefore - winAfter)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const std = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

/** Précision de la partie pour chaque camp, à partir des évaluations (position de départ comprise). */
export function gameAccuracy(scores: Score[], first: Color = 'white'): { white: number; black: number } {
  const wins = scores.map((s) => winProb(s) * 100);
  const n = wins.length - 1;
  if (n < 1) return { white: 100, black: 100 };
  const size = clamp(Math.floor(n / 10), 2, 8);
  const weights: number[] = [];
  for (let i = 0; i < n; i++) {
    const start = clamp(i + 2 - size, 0, Math.max(0, wins.length - size));
    weights.push(clamp(std(wins.slice(start, start + size)), 0.5, 12));
  }
  const res = { white: 100, black: 100 };
  for (const color of ['white', 'black'] as Color[]) {
    const accs: number[] = [];
    const ws: number[] = [];
    for (let i = 0; i < n; i++) {
      const mover: Color = (i % 2 === 0) === (first === 'white') ? 'white' : 'black';
      if (mover !== color) continue;
      const a = color === 'white' ? wins[i] : 100 - wins[i];
      const b = color === 'white' ? wins[i + 1] : 100 - wins[i + 1];
      accs.push(moveAccuracy(a, b));
      ws.push(weights[i]);
    }
    if (!accs.length) continue;
    const tw = ws.reduce((x, y) => x + y, 0);
    const weighted = accs.reduce((s, a, i) => s + a * ws[i], 0) / tw;
    const harmonic = accs.length / accs.reduce((s, a) => s + 1 / Math.max(10, a), 0);
    res[color] = (weighted + harmonic) / 2;
  }
  return res;
}
