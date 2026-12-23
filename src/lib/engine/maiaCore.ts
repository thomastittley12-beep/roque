import { squareFile, squareRank } from 'chessops/util';
import { castlingSide } from 'chessops/chess';
import type { Role } from 'chessops/types';
import { posFromFen, uciOf, type Chess, type NormalMove } from '../chess/core';
import { allMoves } from '../chess/tactics';

/** Maia-3 voit l'échiquier du côté du joueur au trait : 64 cases × 12 types de pièces. */
export const TOKENS = 64 * 12;
export const MOVES = 4352;
const ROLES: Role[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const PROMO: Role[] = ['queen', 'rook', 'bishop', 'knight'];

export function encode(pos: Chess): Float32Array {
  const out = new Float32Array(TOKENS);
  const flip = pos.turn === 'white' ? 0 : 56;
  for (const [sq, piece] of pos.board) {
    const idx = ROLES.indexOf(piece.role) + (piece.color === pos.turn ? 0 : 6);
    out[(sq ^ flip) * 12 + idx] = 1;
  }
  return out;
}

export function moveIndex(pos: Chess, m: NormalMove): number {
  const flip = pos.turn === 'white' ? 0 : 56;
  let to = m.to;
  const side = castlingSide(pos, m);
  if (side) to = squareRank(m.from) * 8 + (side === 'h' ? 6 : 2);
  const from = m.from ^ flip;
  to ^= flip;
  if (m.promotion) return 4096 + (squareFile(from) * 8 + squareFile(to)) * 4 + PROMO.indexOf(m.promotion);
  return from * 64 + to;
}

export interface MaiaOut {
  /** Probabilité que des joueurs de ce niveau jouent chaque coup, triée. */
  moves: { uci: string; p: number }[];
  /** Points espérés du camp au trait entre humains de ce niveau. */
  win: number;
}

export function decode(fen: string, logits: Float32Array, value: Float32Array): MaiaOut {
  const pos = posFromFen(fen);
  const legal = allMoves(pos);
  const raw = legal.map((m) => logits[moveIndex(pos, m)]);
  const max = Math.max(...raw);
  const exp = raw.map((x) => Math.exp(x - max));
  const sum = exp.reduce((a, b) => a + b, 0);
  const moves = legal.map((m, i) => ({ uci: uciOf(pos, m), p: exp[i] / sum })).sort((a, b) => b.p - a.p);
  const vm = Math.max(value[0], value[1], value[2]);
  const [l, d, w] = [value[0], value[1], value[2]].map((x) => Math.exp(x - vm));
  return { moves, win: (w + d / 2) / (l + d + w) };
}

export interface Style {
  /** 1 : fidèle au niveau ; plus bas : plus régulier ; plus haut : plus fantaisiste. */
  temperature: number;
  /** Ignore les coups au-delà de cette masse de probabilité. */
  topP: number;
  /** Préférences ajoutées aux coups (attaque, échanges, etc.). */
  bias?: (pos: Chess, uci: string) => number;
}

export function sample(fen: string, out: MaiaOut, style: Style, rnd: () => number = Math.random): string {
  const pos = posFromFen(fen);
  let acc = 0;
  const kept: { uci: string; w: number }[] = [];
  for (const m of out.moves) {
    kept.push({ uci: m.uci, w: Math.pow(m.p, 1 / style.temperature) * Math.exp(style.bias?.(pos, m.uci) ?? 0) });
    acc += m.p;
    if (acc >= style.topP) break;
  }
  const total = kept.reduce((s, m) => s + m.w, 0);
  let x = rnd() * total;
  for (const m of kept) {
    x -= m.w;
    if (x <= 0) return m.uci;
  }
  return kept[0].uci;
}
