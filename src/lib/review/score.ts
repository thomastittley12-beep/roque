import type { Color } from 'chessops/types';

/**
 * Évaluation du point de vue des Blancs, en centipions.
 * Un mat en n s'écrit ±(100000 − n) ; ±100000 : mat sur l'échiquier.
 */
export type Score = number;

const MATE = 100000;
export const mateScore = (n: number): Score => (n > 0 ? MATE - n : -MATE - n);
export const isMate = (s: Score): boolean => Math.abs(s) > 90000;
/** Nombre de coups avant le mat (0 : mat sur l'échiquier). */
export const mateIn = (s: Score): number => MATE - Math.abs(s);

/** Constante publiée par Lichess, ajustée sur des parties réelles. */
export const WIN_K = 0.00368208;

/** Probabilité de gain des Blancs, de 0 à 1. */
export function winProb(s: Score, k = WIN_K): number {
  if (isMate(s)) return s > 0 ? 1 : 0;
  const cp = Math.max(-1000, Math.min(1000, s));
  return 1 / (1 + Math.exp(-k * cp));
}

/** Points espérés pour un camp. */
export const expected = (s: Score, color: Color, k = WIN_K): number => {
  const w = winProb(s, k);
  return color === 'white' ? w : 1 - w;
};

export const forColor = (s: Score, color: Color): Score => (color === 'white' ? s : -s);

export function showScore(s: Score): string {
  if (Math.abs(s) === MATE) return '#';
  if (isMate(s)) return `${s > 0 ? '' : '-'}M${mateIn(s)}`;
  const v = s / 100;
  if (Math.abs(v) < 0.005) return '0.0';
  return `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(Math.abs(v) >= 10 ? 0 : 1)}`;
}

export const pct = (x: number): string => `${Math.round(x * 100)} %`;
