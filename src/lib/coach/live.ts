import { INITIAL_FEN, type Color, type Ply } from '../chess/core';
import { kvGet, kvSet } from '../db/local';

/** Partie en cours, gardée au cas où le téléphone ferme l'app. */
export interface LiveGame {
  id: string;
  kind: 'coach' | 'bot';
  bot?: string;
  elo: number;
  me: Color;
  startFen: string;
  plies: Ply[];
  startedAt: number;
  hints: number;
  backs: number;
  clock?: { white: number; black: number; inc: number };
}
const KEY = 'partie-en-cours';
export const loadGame = (): Promise<LiveGame | undefined> => kvGet<LiveGame>(KEY);
export const saveGame = (g: LiveGame): Promise<void> => kvSet(KEY, g);
export const clearGame = (): Promise<void> => kvSet(KEY, undefined);

export function newGame(o: { kind: LiveGame['kind']; elo: number; me: Color | 'hasard'; bot?: string; minutes?: number; inc?: number; startFen?: string }): LiveGame {
  const ms = o.minutes ? o.minutes * 60_000 : undefined;
  return {
    id: crypto.randomUUID(), kind: o.kind, bot: o.bot, elo: o.elo, me: o.me === 'hasard' ? (Math.random() < 0.5 ? 'white' : 'black') : o.me,
    startFen: o.startFen ?? INITIAL_FEN, plies: [], startedAt: Date.now(), hints: 0, backs: 0, clock: ms ? { white: ms, black: ms, inc: (o.inc ?? 0) * 1000 } : undefined,
  };
}
