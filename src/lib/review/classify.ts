import { attacks } from 'chessops/attacks';
import { Chess, after, legalMove, other, posFromFen, type Color } from '../chess/core';
import { VALUE, allMoves, exchange, hangingPieces } from '../chess/tactics';
import { WIN_K, expected, isMate, type Score } from './score';
import type { Cls } from './classes';

export interface LineEval { score: Score; pv: string[] }
export interface PosEval { lines: LineEval[]; depth: number }

/**
 * Chess.com ajuste ses étiquettes au niveau du joueur : à bas niveau, un même
 * écart d'évaluation coûte un peu moins de points espérés.
 */
export function ratingK(rating?: number): number {
  if (!rating) return WIN_K;
  const f = 0.85 + (0.15 * (Math.min(1800, Math.max(800, rating)) - 800)) / 1000;
  return WIN_K * f;
}

/**
 * L'adversaire peut-il prendre sur `sq` sans que nous regagnions aussitôt l'équivalent, là ou ailleurs ?
 * Sinon, ce n'est pas un sacrifice mais un échange ou une contre-attaque.
 */
function trulyLost(next: Chess, sq: number, gained: number): boolean {
  const price = VALUE[next.board.getRole(sq)!] - gained;
  return allMoves(next).some((m) => {
    if (m.to !== sq || exchange(next, m) - gained < 2) return false;
    const reply = after(next, m);
    const back = Math.max(0, ...allMoves(reply).map((r) => exchange(reply, r)));
    return price - (back >= 2 ? back : 0) >= 2;
  });
}

/** Pièce réellement offerte : l'adversaire peut la prendre et garder l'avantage matériel. */
export function isSacrifice(before: Chess, uci: string): boolean {
  const move = legalMove(before, uci);
  if (!move) return false;
  const us = before.turn;
  const next = after(before, move);
  if (next.isCheckmate()) return false;
  const target = before.board.get(move.to);
  const gained = (target && target.color === other(us) ? VALUE[target.role] : 0) + (move.promotion ? VALUE[move.promotion] - 1 : 0);
  // hangingPieces compte l'adversaire au trait : c'est bien son tour après le coup.
  const offered = hangingPieces(next, us).filter((h) => VALUE[h.role] >= 3);
  if (!offered.length) return false;
  const already = hangingPieces(before, us);
  const worst = offered[0];
  if (worst.gain - gained < 2 || !trulyLost(next, worst.sq, gained)) return false;
  if (worst.sq === move.to) return exchange(before, move) <= -2;
  // Pièce laissée en prise : seulement si elle pouvait être mise à l'abri.
  const was = already.find((h) => h.sq === worst.sq);
  if (!was) return true;
  return attacks(before.board.get(worst.sq)!, worst.sq, before.board.occupied).nonEmpty() && worst.gain >= 3;
}

/** Prise d'une pièce laissée sans défense : un bon coup, mais qui saute aux yeux. */
function isEasyCapture(fen: string, uci: string): boolean {
  const pos = posFromFen(fen);
  const move = legalMove(pos, uci);
  if (!move) return false;
  const target = pos.board.get(move.to);
  return !!target && target.color !== pos.turn && exchange(pos, move) >= VALUE[target.role] && target.role !== 'pawn';
}

export interface ClassifyInput {
  fen: string;
  uci: string;
  color: Color;
  before: PosEval;
  after: PosEval;
  /** Points espérés perdus par l'adversaire au coup précédent. */
  prevLoss: number;
  /** Case d'arrivée du coup précédent. */
  prevTo?: string;
  inBook: boolean;
  legalCount: number;
  rating?: number;
}

export interface Classified { cls: Cls; loss: number }

export function classify(i: ClassifyInput): Classified {
  const k = ratingK(i.rating);
  const ep = (s: Score) => expected(s, i.color, k);
  const best = i.before.lines[0];
  const second = i.before.lines[1];
  const e0 = ep(best.score);
  const e1 = ep(i.after.lines[0].score);
  const isBest = best.pv[0] === i.uci;
  const loss = isBest ? 0 : Math.max(0, e0 - e1);

  if (i.inBook && loss < 0.1 && !isMate(i.after.lines[0].score)) return { cls: 'theorie', loss };
  if (i.legalCount === 1) return { cls: 'force', loss: 0 };

  const obvious = i.prevTo === i.uci.slice(2, 4);
  const alt = second ? ep(second.score) : 0;
  const good = loss <= ((i.rating ?? 1500) < 1200 ? 0.03 : 0.02);
  if (good && second) {
    const winningAnyway = alt >= 0.97 || (isMate(second.score) && alt === 1);
    const gap = Math.max(e0, e1) - alt;
    // Brillant : un vrai sacrifice, qui change quelque chose. Déjà gagnant sans lui, ou aussi bon sans lui, ce n'en est pas un.
    if (alt < 0.8 && gap >= 0.05 && e1 >= 0.45 && isSacrifice(posFromFen(i.fen), i.uci)) return { cls: 'brillant', loss };
    const turns = (e1 >= 0.7 && alt < 0.6) || (e1 >= 0.42 && alt < 0.3) || gap >= 0.25;
    if (!winningAnyway && !obvious && gap >= 0.12 && turns && e1 >= 0.35 && !isEasyCapture(i.fen, i.uci)) return { cls: 'superbe', loss };
  }
  if (isBest || loss <= 0.0005) return { cls: 'meilleur', loss };
  if (loss < 0.02) return { cls: 'excellent', loss };
  if (loss < 0.05) return { cls: 'bon', loss };
  // Occasion ratée : l'adversaire venait de se tromper et l'avantage s'envole sans devenir perdant.
  if (loss >= 0.1 && i.prevLoss >= 0.1 && e0 >= 0.65 && e1 >= 0.35) return { cls: 'manque', loss };
  if (loss < 0.1) return { cls: 'imprecision', loss };
  if (loss < 0.2) return { cls: 'erreur', loss };
  return { cls: 'gaffe', loss };
}
