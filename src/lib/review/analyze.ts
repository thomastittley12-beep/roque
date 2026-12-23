import { posFromFen, plyColor, epdOfFen, type Color, type Ply } from '../chess/core';
import { explainMove, type Tag } from '../chess/explain';
import { phaseOf, type Phase } from '../chess/tactics';
import type { Uci } from '../engine/uci';
import type { Book } from '../openings';
import { accuracyOf } from './accuracy';
import { classify, type PosEval } from './classify';
import type { Cls } from './classes';
import { expected, type Score } from './score';

export interface ReviewedMove {
  cls: Cls;
  /** Points espérés perdus, de 0 à 1. */
  loss: number;
  tags?: Tag[];
}

/** À augmenter quand les étiquettes ou la précision changent : les anciennes analyses se mettent à jour seules. */
export const REVIEW_VERSION = 3;

export interface Review {
  v: number;
  /** Évaluations de toutes les positions, départ compris. */
  evals: { s: Score; pv: string[]; s2?: Score; d: number }[];
  moves: ReviewedMove[];
  phases: Phase[];
  accuracy: { white: number; black: number };
  opening?: { eco: string; name: string; ply: number };
}


/** Évaluation d'une position terminée, sans passer par le moteur. */
export function terminalEval(fen: string): PosEval | undefined {
  const pos = posFromFen(fen);
  if (pos.isCheckmate()) return { lines: [{ score: pos.turn === 'white' ? -100000 : 100000, pv: [] }], depth: 99 };
  if (pos.isStalemate() || pos.isInsufficientMaterial()) return { lines: [{ score: 0, pv: [] }], depth: 99 };
  return undefined;
}

export interface EvalOpts { nodes?: number; depth?: number; multipv?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void }

/** Évalue une suite de positions en partageant le travail entre plusieurs moteurs. */
export async function evaluateAll(fens: string[], engines: Uci[], o: EvalOpts): Promise<PosEval[]> {
  const out: PosEval[] = new Array(fens.length);
  let next = 0;
  let done = 0;
  await Promise.all(engines.map(async (engine) => {
    while (next < fens.length) {
      const i = next++;
      out[i] = terminalEval(fens[i]) ?? await engine.search(fens[i], { nodes: o.nodes, depth: o.depth, multipv: o.multipv ?? 2, signal: o.signal });
      o.onProgress?.(++done, fens.length);
    }
  }));
  return out;
}

export interface BuildInput {
  startFen: string;
  plies: Ply[];
  evals: PosEval[];
  opening?: Book;
  ratings?: { white?: number; black?: number };
}

export const capturedOn = (fen: string, uci: string): string | undefined => {
  const pos = posFromFen(fen);
  const sq = uci.slice(2, 4);
  const i = (sq.charCodeAt(1) - 49) * 8 + sq.charCodeAt(0) - 97;
  const target = pos.board.get(i);
  return target && target.color !== pos.turn ? sq : undefined;
};

export function buildReview({ startFen, plies, evals, opening: ref, ratings }: BuildInput): Review {
  const moves: ReviewedMove[] = [];
  const phases: Phase[] = [];
  const lost: Record<Color, number[]> = { white: [], black: [] };
  let opening: Review['opening'];
  let book = !!ref;
  let prevLoss = 0;
  let prevTo: string | undefined;
  plies.forEach((ply, i) => {
    const fen = i === 0 ? startFen : plies[i - 1].fen;
    const pos = posFromFen(fen);
    phases.push(phaseOf(pos));
    const color = plyColor(startFen, i);
    const epd = epdOfFen(ply.fen);
    const named = ref?.name(epd);
    if (named) opening = { ...named, ply: i };
    // La théorie s'arrête au premier coup inconnu.
    if (book && !ref!.has(epd)) book = false;
    let legal = 0;
    for (const d of pos.allDests().values()) legal += d.size();
    const r = classify({
      fen, uci: ply.uci, color, before: evals[i], after: evals[i + 1], prevLoss, prevTo,
      inBook: book, legalCount: legal, rating: ratings?.[color],
    });
    const m: ReviewedMove = { cls: r.cls, loss: Math.round(r.loss * 1000) / 1000 };
    if (['imprecision', 'erreur', 'gaffe', 'manque'].includes(r.cls)) {
      m.tags = explainMove(contextFor(startFen, plies, evals.map(slim), i, r.cls, true)).tags;
    }
    moves.push(m);
    // Une gaffe reste une gaffe, même dans une ligne qui porte un nom.
    const kept = r.cls === 'theorie' || evals[i].lines[0].pv[0] === ply.uci;
    lost[color].push(kept ? 0 : expected(evals[i].lines[0].score, color) - expected(evals[i + 1].lines[0].score, color));
    prevLoss = r.loss;
    prevTo = ply.uci.slice(2, 4);
  });
  return {
    v: REVIEW_VERSION,
    evals: evals.map(slim),
    moves,
    phases,
    accuracy: { white: accuracyOf(lost.white), black: accuracyOf(lost.black) },
    opening,
  };
}

/** Refait l'analyse à partir des évaluations gardées, sans moteur. */
export function rebuildReview(old: Review, input: Omit<BuildInput, 'evals'>): Review {
  return buildReview({ ...input, evals: old.evals.map((e) => ({ lines: [{ score: e.s, pv: e.pv }, ...(e.s2 === undefined ? [] : [{ score: e.s2, pv: [] }])], depth: e.d })) });
}

const slim = (e: PosEval): Review['evals'][number] => ({
  s: e.lines[0].score, pv: e.lines[0].pv.slice(0, 10), s2: e.lines[1]?.score, d: e.depth,
});

/** Rassemble ce qu'il faut pour expliquer le demi-coup i. */
export function contextFor(startFen: string, plies: Ply[], evals: Review['evals'], i: number, cls: Cls, mine: boolean, opening?: string) {
  const fen = i === 0 ? startFen : plies[i - 1].fen;
  const prev = i > 0 ? plies[i - 1] : undefined;
  const prevFen = i > 1 ? plies[i - 2].fen : startFen;
  const own = i > 1 ? plies[i - 2] : undefined;
  const twice = !!own && own.uci.slice(2, 4) === plies[i].uci.slice(0, 2);
  return {
    fen, uci: plies[i].uci, cls, mine, opening, twice,
    bestPv: evals[i].pv, replyPv: evals[i + 1].pv,
    before: evals[i].s, after: evals[i + 1].s, second: evals[i].s2,
    recapture: !!prev && capturedOn(prevFen, prev.uci) === plies[i].uci.slice(2, 4),
  };
}

/** Moments clés : les coups qui ont fait la partie, dans l'ordre. */
export function keyMoments(startFen: string, r: Review, max = 10): number[] {
  const weight = (i: number): number => {
    const m = r.moves[i];
    const swing = Math.abs(expected(r.evals[i + 1].s, 'white') - expected(r.evals[i].s, 'white'));
    const bonus: Partial<Record<Cls, number>> = { brillant: 1, superbe: 0.6, gaffe: 0.5, manque: 0.35, erreur: 0.25 };
    return (bonus[m.cls] ?? 0) + swing;
  };
  const picks = r.moves
    .map((_, i) => i)
    .filter((i) => ['brillant', 'superbe', 'gaffe', 'manque', 'erreur'].includes(r.moves[i].cls))
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, max);
  const lastBook = r.moves.reduce((n, m, i) => (m.cls === 'theorie' ? i : n), -1);
  if (lastBook >= 0) picks.push(lastBook);
  void startFen;
  return [...new Set(picks)].sort((a, b) => a - b);
}

export interface PhaseStat { phase: Phase; moves: number; loss: number }
export function phaseStats(startFen: string, r: Review, color: Color): PhaseStat[] {
  return (['ouverture', 'milieu', 'finale'] as Phase[]).map((phase) => {
    let moves = 0;
    let loss = 0;
    r.moves.forEach((m, i) => {
      if (r.phases[i] !== phase || plyColor(startFen, i) !== color) return;
      moves++;
      loss += m.loss;
    });
    return { phase, moves, loss: moves ? loss / moves : 0 };
  });
}
