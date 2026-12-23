import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, playUci, plyColor, posFromFen, type Ply } from '../src/lib/chess/core';
import type { GameRow } from '../src/lib/db/types';
import { parseBook } from '../src/lib/openings';
import { buildReview, rebuildReview } from '../src/lib/review/analyze';
import { gameRatings, knownRatings } from '../src/lib/review/rating';

/** Vraies parties publiques de Chess.com, sans noms, avec la précision affichée par le site et les évaluations de Stockfish. */
interface Sample { w: number; b: number; acc: [number, number]; moves: string; s: number[]; s2: (number | null)[]; best: string }
const games = JSON.parse(readFileSync('tests/fixtures/chesscom.json', 'utf8')) as Sample[];
const book = parseBook(JSON.parse(readFileSync('public/data/ouvertures.json', 'utf8')));

const reviewed = games.map((g) => {
  const plies: Ply[] = [];
  let pos = posFromFen(INITIAL_FEN);
  for (const u of g.moves.split(' ')) { const r = playUci(pos, u)!; plies.push(r.ply); pos = r.pos; }
  const best = g.best.split(' ');
  const evals = g.s.map((score, i) => ({ depth: 14, lines: [{ score, pv: best[i] ? [best[i]] : [] }, ...(g.s2[i] === null ? [] : [{ score: g.s2[i]!, pv: [] }])] }));
  const input = { startFen: INITIAL_FEN, plies, opening: book, ratings: { white: g.w, black: g.b } };
  return { g, input, review: buildReview({ ...input, evals }) };
});
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

describe('réglage sur de vraies parties de Chess.com', () => {
  const gaps = reviewed.flatMap(({ g, review }) => [review.accuracy.white - g.acc[0], review.accuracy.black - g.acc[1]]);
  it('donne la même précision, à quelques points près', () => {
    expect(Math.abs(mean(gaps))).toBeLessThan(2);
    expect(mean(gaps.map(Math.abs))).toBeLessThan(5);
  });
  it('garde les coups brillants rares', () => {
    const n = reviewed.reduce((s, { review }) => s + review.moves.filter((m) => m.cls === 'brillant').length, 0);
    expect(n / (reviewed.length * 2)).toBeLessThan(0.1);
  });
  it('estime un niveau proche du vrai classement', () => {
    // La médiane, car le plancher de 100 tire la moyenne des petits niveaux vers le haut.
    const est = reviewed.map(({ g, review }) => ({ g, e: gameRatings({ source: 'chesscom' }, INITIAL_FEN, review, { white: g.w, black: g.b }) }));
    const off = est.flatMap(({ g, e }) => [e.white - g.w, e.black - g.b]).sort((a, b) => a - b);
    expect(Math.abs(off[off.length >> 1])).toBeLessThan(150);
  });
  it('se refait à l’identique sans moteur', () => {
    const { input, review } = reviewed[0];
    const again = rebuildReview(review, input);
    expect(again.accuracy).toEqual(review.accuracy);
    expect(again.moves.map((m) => m.cls)).toEqual(review.moves.map((m) => m.cls));
  });
});

describe('échelles de classement', () => {
  const at = (source: GameRow['source'], url?: string) => knownRatings({ source, url, whiteElo: 1000, blackElo: undefined });
  it('ramène Lichess et les bots à l’échelle de Chess.com', () => {
    expect(at('chesscom')).toEqual({ white: 1000, black: undefined });
    expect(at('pgn', 'https://www.chess.com/game/1').white).toBe(1000);
    expect(at('lichess').white).toBeCloseTo(670, 0);
    expect(at('pgn', 'https://lichess.org/abc').white).toBeCloseTo(670, 0);
    expect(at('bot').white).toBeCloseTo(670, 0);
  });
  it('rend le niveau sur l’échelle de la partie, et moins tranché si la partie est courte', () => {
    const perfect = (n: number) => ({ v: 2, evals: [], phases: [], accuracy: { white: 100, black: 100 }, moves: Array.from({ length: n }, () => ({ cls: 'meilleur' as const, loss: 0 })) });
    const long = gameRatings({ source: 'chesscom' }, INITIAL_FEN, perfect(80), { white: 800, black: 800 }).white;
    const short = gameRatings({ source: 'chesscom' }, INITIAL_FEN, perfect(16), { white: 800, black: 800 }).white;
    expect(long).toBeGreaterThan(short);
    expect(short).toBeGreaterThan(800);
    expect(gameRatings({ source: 'lichess' }, INITIAL_FEN, perfect(80), { white: 800, black: 800 }).white).toBeGreaterThan(long);
    expect(plyColor(INITIAL_FEN, 1)).toBe('black');
  });
});
