import { epdOfFen, parseGame, plyColor, type Color, type Ply } from '../chess/core';
import { explainMove } from '../chess/explain';
import { get, put, putMany } from '../db/local';
import type { CardRow, GameRow, GameSummary, Settings } from '../db/types';
import { enginePool } from '../engine/stockfish';
import { loadBook } from '../openings';
import { newSrs } from '../srs';
import { buildReview, contextFor, evaluateAll, phaseStats, type Review } from './analyze';
import type { Cls } from './classes';
import { gameRatings } from './rating';
import { expected } from './score';

export const NODES: Record<Settings['analysis'], number> = { rapide: 60_000, standard: 200_000, profonde: 800_000 };

export function summarize(startFen: string, plies: Ply[], r: Review, me: Color | null, known: { white?: number; black?: number }): GameSummary {
  const counts: GameSummary['counts'] = { white: {}, black: {} };
  const tags: GameSummary['tags'] = {};
  r.moves.forEach((m, i) => {
    const c = plyColor(startFen, i);
    counts[c][m.cls] = (counts[c][m.cls] ?? 0) + 1;
    if (c === me) m.tags?.forEach((t) => { tags[t] = (tags[t] ?? 0) + 1; });
  });
  return {
    accuracy: r.accuracy, counts, tags, moves: plies.length,
    phases: { white: phaseStats(startFen, r, 'white'), black: phaseStats(startFen, r, 'black') },
    rating: gameRatings(startFen, r, known),
    opening: r.opening && { eco: r.opening.eco, name: r.opening.name },
  };
}

const TRAIN: Cls[] = ['gaffe', 'erreur', 'manque'];

/** Transforme tes erreurs en exercices, sauf quand la partie était déjà jouée. */
export function mistakeCards(game: GameRow, startFen: string, plies: Ply[], r: Review): Omit<CardRow, 'updatedAt' | 'dirty'>[] {
  if (!game.me) return [];
  const out: Omit<CardRow, 'updatedAt' | 'dirty'>[] = [];
  r.moves.forEach((m, i) => {
    if (plyColor(startFen, i) !== game.me || !TRAIN.includes(m.cls)) return;
    const before = r.evals[i];
    if (!before.pv[0]) return;
    const e0 = expected(before.s, game.me!);
    const e1 = expected(r.evals[i + 1].s, game.me!);
    if (e0 < 0.12 || e1 > 0.92) return;
    const fen = i === 0 ? startFen : plies[i - 1].fen;
    const text = explainMove(contextFor(startFen, plies, r.evals, i, m.cls, true)).text;
    out.push({
      id: `erreur-${epdOfFen(fen).replace(/[ /]/g, '_')}`,
      kind: 'erreur', fen, solution: [before.pv[0]],
      info: { played: plies[i].uci, text, gameId: game.id, ply: i, prev: i > 0 ? plies[i - 1].uci : undefined, tags: m.tags, best: before.pv.slice(0, 6) },
      srs: newSrs(),
    });
  });
  return out;
}

export interface ReviewOpts { preset: Settings['analysis']; signal?: AbortSignal; onProgress?: (p: number) => void }

/** Analyse une partie, garde le résultat et prépare les exercices. */
export async function reviewGame(game: GameRow, o: ReviewOpts): Promise<{ game: GameRow; review: Review }> {
  const { startFen, plies } = parseGame(game.pgn);
  if (!plies.length) throw new Error('Cette partie ne contient aucun coup.');
  const book = await loadBook().catch(() => undefined);
  const pool = enginePool(Math.min(plies.length + 1, 6));
  try {
    const evals = await evaluateAll([startFen, ...plies.map((p) => p.fen)], pool.engines, {
      nodes: NODES[o.preset], signal: o.signal, onProgress: (d, t) => o.onProgress?.(d / t),
    });
    const known = { white: game.whiteElo, black: game.blackElo };
    const review = buildReview({ startFen, plies, evals, opening: book, ratings: known });
    const summary = summarize(startFen, plies, review, game.me, known);
    await put('reviews', { id: game.id, review });
    const saved = await put('games', { ...game, summary });
    const cards = mistakeCards(saved, startFen, plies, review);
    const fresh = [];
    for (const c of cards) if (!(await get('cards', c.id))) fresh.push(c);
    await putMany('cards', fresh);
    return { game: saved, review };
  } finally {
    pool.dispose();
  }
}
