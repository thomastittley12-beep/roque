import { other, playUci, posFromFen, type Chess, type Color, type Ply } from '../chess/core';

export interface Puzzle {
  id: string;
  /** Position avant le coup adverse qui lance le problème. */
  fen: string;
  /** moves[0] est joué par l'adversaire, puis c'est à toi. */
  moves: string[];
  rating: number;
  themes: string[];
}

export interface Solving {
  puzzle: Puzzle;
  me: Color;
  /** Coups joués depuis la position de départ. */
  plies: Ply[];
  pos: Chess;
  status: 'joue' | 'gagne' | 'perdu';
}

export function start(puzzle: Puzzle): Solving {
  const pos = posFromFen(puzzle.fen);
  const first = playUci(pos, puzzle.moves[0]);
  if (!first) throw new Error(`Problème invalide : ${puzzle.id}`);
  return { puzzle, me: other(pos.turn), plies: [first.ply], pos: first.pos, status: 'joue' };
}

export interface Step { state: Solving; ok: boolean; mine: Ply; reply?: Ply }

/** Joue un coup : renvoie la suite forcée, la victoire ou l'échec. Tout mat est accepté. */
export function step(s: Solving, uci: string): Step | undefined {
  if (s.status !== 'joue') return undefined;
  const r = playUci(s.pos, uci);
  if (!r) return undefined;
  const want = s.puzzle.moves[s.plies.length];
  const ok = uci === want || r.pos.isCheckmate();
  if (!ok) return { state: { ...s, status: 'perdu' }, ok, mine: r.ply };
  const plies = [...s.plies, r.ply];
  const next = s.puzzle.moves[plies.length];
  if (!next || r.pos.isCheckmate()) return { state: { ...s, plies, pos: r.pos, status: 'gagne' }, ok, mine: r.ply };
  const o = playUci(r.pos, next)!;
  return { state: { ...s, plies: [...plies, o.ply], pos: o.pos }, ok, mine: r.ply, reply: o.ply };
}

export const expectedMove = (s: Solving): string => s.puzzle.moves[s.plies.length];
/** Nombre de coups à trouver. */
export const userMoves = (p: Puzzle): number => Math.floor(p.moves.length / 2);

/** Toute la ligne, pour la revoir après coup. */
export function fullLine(p: Puzzle): Ply[] {
  let pos = posFromFen(p.fen);
  const out: Ply[] = [];
  for (const m of p.moves) {
    const r = playUci(pos, m);
    if (!r) break;
    out.push(r.ply);
    pos = r.pos;
  }
  return out;
}
