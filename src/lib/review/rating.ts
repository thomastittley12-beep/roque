import type { Color } from '../chess/core';
import { plyColor } from '../chess/core';
import type { Review } from './analyze';

/**
 * Niveau de jeu estimé pour la partie. Part de la perte moyenne par coup, puis tient compte
 * du niveau réel des joueurs : une partie facile à jouer ne fait pas de toi un grand maître.
 */
export function gameRatings(startFen: string, r: Review, known: { white?: number; black?: number }): { white: number; black: number } {
  const one = (color: Color): number => {
    let loss = 0;
    let n = 0;
    r.moves.forEach((m, i) => {
      if (plyColor(startFen, i) !== color || m.cls === 'theorie' || m.cls === 'force') return;
      loss += Math.min(0.5, m.loss);
      n++;
    });
    const base = 3000 * Math.exp(-16 * (n ? loss / n : 0.02));
    // Peu de coups joués : l'estimation reste proche du niveau connu, ou de la moyenne.
    const prior = known[color] ?? known[color === 'white' ? 'black' : 'white'] ?? 1000;
    const trust = Math.min(1, n / 25);
    const mixed = base * (0.35 + 0.3 * trust) + prior * (0.65 - 0.3 * trust);
    return Math.round(Math.max(100, Math.min(3000, mixed)) / 50) * 50;
  };
  return { white: one('white'), black: one('black') };
}
