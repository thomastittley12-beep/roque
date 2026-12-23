import { other, plyColor, type Color } from '../chess/core';
import { fromChesscom, toChesscom } from '../coach/bots';
import type { GameRow } from '../db/types';
import type { Review } from './analyze';

type Pair = { white?: number; black?: number };
type Where = Pick<GameRow, 'source' | 'url'>;

/** Les parties de Lichess, du coach et des bots suivent l'échelle de Lichess ; les autres, celle de Chess.com. */
const onLichess = (g: Where): boolean => (g.source === 'pgn' ? /lichess\.org/.test(g.url ?? '') : g.source !== 'chesscom' && g.source !== 'ami');
export const onChesscom = (g: Where, elo: number): number => (onLichess(g) ? toChesscom(elo) : elo);

/** Classements connus des deux joueurs, sur l'échelle de Chess.com. */
export function knownRatings(g: Where & Pick<GameRow, 'whiteElo' | 'blackElo'>): Pair {
  return { white: g.whiteElo && onChesscom(g, g.whiteElo), black: g.blackElo && onChesscom(g, g.blackElo) };
}

/** Précision moyenne à chaque niveau, mesurée sur de vraies parties de Chess.com. */
const usual = (elo: number): number => 62.8 + 0.0092 * elo;
/** Ce que vaut un point de précision de plus ou de moins que d'habitude. */
const PER_POINT = 38;

/**
 * Niveau de jeu de la partie : ton classement, corrigé par l'écart entre ta précision et celle
 * des joueurs de ton niveau. Une partie courte compte moins, elle en dit moins sur toi.
 */
export function gameRatings(g: Where, startFen: string, r: Review, known: Pair): { white: number; black: number } {
  const one = (color: Color): number => {
    const played = r.moves.filter((m, i) => plyColor(startFen, i) === color && m.cls !== 'theorie' && m.cls !== 'force').length;
    const base = known[color] ?? known[other(color)] ?? 1000;
    const elo = base + PER_POINT * Math.min(1, played / 25) * (r.accuracy[color] - usual(base));
    const shown = Math.max(100, Math.min(3000, elo));
    return Math.round((onLichess(g) ? fromChesscom(shown) : shown) / 50) * 50;
  };
  return { white: one('white'), black: one('black') };
}
