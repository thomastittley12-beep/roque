import {
  attacks, bishopAttacks, kingAttacks, knightAttacks, pawnAttacks, rookAttacks, between, ray,
} from 'chessops/attacks';
import type { Board } from 'chessops/board';
import { SquareSet } from 'chessops/squareSet';
import { squareFile, squareRank } from 'chessops/util';
import { Chess, after, other, type Color, type NormalMove, type Role, type Square } from './core';

export const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

/** Pièces de `color` qui attaquent une case, pour une occupation donnée. */
export function attackersOf(board: Board, sq: Square, color: Color, occ: SquareSet = board.occupied): SquareSet {
  const rq = board.rook.union(board.queen);
  const bq = board.bishop.union(board.queen);
  return board[color].intersect(
    rookAttacks(sq, occ).intersect(rq)
      .union(bishopAttacks(sq, occ).intersect(bq))
      .union(knightAttacks(sq).intersect(board.knight))
      .union(kingAttacks(sq).intersect(board.king))
      .union(pawnAttacks(other(color), sq).intersect(board.pawn)),
  );
}

/** La même position, comme si c'était à `color` de jouer. */
export function withTurn(pos: Chess, color: Color): Chess {
  if (pos.turn === color) return pos;
  const p = pos.clone();
  p.turn = color;
  p.epSquare = undefined;
  return p;
}

const promo = (pos: Chess, from: Square, to: Square): Role | undefined =>
  pos.board.get(from)?.role === 'pawn' && (squareRank(to) === 0 || squareRank(to) === 7) ? 'queen' : undefined;

/** La pièce la moins chère du camp au trait qui peut légalement prendre sur la case. */
export function cheapestCapturer(pos: Chess, sq: Square): Square | undefined {
  const ctx = pos.ctx();
  let best: Square | undefined;
  for (const from of attackersOf(pos.board, sq, pos.turn)) {
    if (!pos.dests(from, ctx).has(sq)) continue;
    if (best === undefined || VALUE[pos.board.getRole(from)!] < VALUE[pos.board.getRole(best)!]) best = from;
  }
  return best;
}

/**
 * Bilan de la meilleure prise sur la case pour le camp au trait, échanges compris.
 * undefined si aucune prise légale ; peut être négatif (prise perdante).
 */
export function rawCapture(pos: Chess, sq: Square): number | undefined {
  const target = pos.board.get(sq);
  if (!target || target.color === pos.turn || target.role === 'king') return undefined;
  const from = cheapestCapturer(pos, sq);
  if (from === undefined) return undefined;
  return exchange(pos, { from, to: sq, promotion: promo(pos, from, sq) });
}

/** Gain net (≥ 0) si le camp au trait prend sur la case. */
export const captureGain = (pos: Chess, sq: Square): number => Math.max(0, rawCapture(pos, sq) ?? 0);

/** Bilan matériel d'un coup précis, recaptures comprises. */
export function exchange(pos: Chess, move: NormalMove): number {
  const mover = pos.board.get(move.from)!;
  const target = pos.board.get(move.to);
  let won = 0;
  if (target && target.color !== mover.color) won = VALUE[target.role];
  else if (mover.role === 'pawn' && squareFile(move.from) !== squareFile(move.to)) won = 1;
  if (move.promotion) won += VALUE[move.promotion] - 1;
  return won - captureGain(after(pos, move), move.to);
}

export interface Hanging {
  sq: Square;
  role: Role;
  /** Ce que l'adversaire gagne en prenant. */
  gain: number;
  defended: boolean;
}

/** Pièces de `color` que l'adversaire gagnerait s'il jouait maintenant. */
export function hangingPieces(pos: Chess, color: Color): Hanging[] {
  const p = withTurn(pos, other(color));
  const out: Hanging[] = [];
  for (const sq of p.board[color]) {
    const role = p.board.getRole(sq)!;
    if (role === 'king') continue;
    if (attackersOf(p.board, sq, p.turn).isEmpty()) continue;
    const gain = captureGain(p, sq);
    if (gain > 0) out.push({ sq, role, gain, defended: attackersOf(p.board, sq, color).nonEmpty() });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

export interface Target { sq: Square; role: Role }

/** Fourchette créée par la pièce arrivée sur `sq` (au trait adverse). */
export function forkTargets(afterPos: Chess, sq: Square): Target[] {
  const board = afterPos.board;
  const piece = board.get(sq);
  if (!piece || piece.role === 'king') return [];
  const refute = rawCapture(afterPos, sq);
  if (refute !== undefined && refute >= 0) return [];
  const us = piece.color;
  const ours = withTurn(afterPos, us);
  const targets: Target[] = [];
  for (const t of attacks(piece, sq, board.occupied).intersect(board[other(us)])) {
    const role = board.getRole(t)!;
    if (role === 'king') targets.push({ sq: t, role });
    else if (role === 'pawn') continue;
    else if (VALUE[role] > VALUE[piece.role] || exchange(ours, { from: sq, to: t }) > 0) targets.push({ sq: t, role });
  }
  if (targets.length < 2) return [];
  return targets.sort((a, b) => VALUE[b.role] - VALUE[a.role]);
}

export interface Line { slider: Square; front: Target; back: Target; kind: 'clouage' | 'enfilade' }

/** Clouages et enfilades exercés par les pièces à longue portée de `color`. */
export function lines(pos: Chess, color: Color): Line[] {
  const { board } = pos;
  const out: Line[] = [];
  const foes = board[other(color)];
  for (const s of board[color].intersect(board.bishop.union(board.rook).union(board.queen))) {
    const piece = board.get(s)!;
    for (const f of attacks(piece, s, board.occupied).intersect(foes)) {
      const fr = board.getRole(f)!;
      if (fr === 'pawn') continue;
      const beyond = attacks(piece, s, board.occupied.without(f)).intersect(ray(s, f)).intersect(foes).without(f);
      for (const b of beyond) {
        if (!between(s, b).has(f)) continue;
        const br = board.getRole(b)!;
        if (br === 'pawn') continue;
        const front = { sq: f, role: fr };
        const back = { sq: b, role: br };
        const backWorth = br === 'king' || VALUE[br] > VALUE[piece.role] || attackersOf(board, b, other(color), board.occupied.without(f)).isEmpty();
        if (VALUE[br] > VALUE[fr] && backWorth && VALUE[fr] >= 3) out.push({ slider: s, front, back, kind: 'clouage' });
        else if (VALUE[fr] > VALUE[br] && VALUE[fr] > VALUE[piece.role] && backWorth) out.push({ slider: s, front, back, kind: 'enfilade' });
      }
    }
  }
  return out;
}

export interface Discovery { slider: Square; target: Target }

/** Attaques ouvertes par le départ d'une pièce (attaque ou échec à la découverte). */
export function discoveries(before: Chess, move: NormalMove, afterPos: Chess): Discovery[] {
  const us = before.turn;
  const b0 = before.board;
  const b1 = afterPos.board;
  const ours = withTurn(afterPos, us);
  const out: Discovery[] = [];
  for (const s of b1[us].intersect(b1.bishop.union(b1.rook).union(b1.queen)).without(move.to)) {
    const piece = b1.get(s)!;
    if (b0.get(s)?.role !== piece.role || !ray(s, move.from).has(s)) continue;
    const fresh = attacks(piece, s, b1.occupied).diff(attacks(piece, s, b0.occupied)).intersect(b1[other(us)]);
    for (const t of fresh) {
      if (!between(s, t).has(move.from)) continue;
      const role = b1.getRole(t)!;
      if (role === 'king') out.push({ slider: s, target: { sq: t, role } });
      else if (role !== 'pawn' && (VALUE[role] > VALUE[piece.role] || exchange(ours, { from: s, to: t }) > 0)) {
        out.push({ slider: s, target: { sq: t, role } });
      }
    }
  }
  return out.sort((a, b) => VALUE[b.target.role] - VALUE[a.target.role]);
}

/** Pièce adverse attaquée qui n'a aucune case sûre (position au trait adverse). */
export function trappedPiece(afterPos: Chess): Target | undefined {
  const them = afterPos.turn;
  if (afterPos.isCheck()) return undefined;
  const ctx = afterPos.ctx();
  for (const h of hangingPieces(afterPos, them)) {
    if (h.role === 'pawn') continue;
    let safe = false;
    for (const to of afterPos.dests(h.sq, ctx)) {
      if (exchange(afterPos, { from: h.sq, to }) >= 0) { safe = true; break; }
    }
    if (safe) continue;
    // La pièce attaquante peut-elle être prise ?
    const hitters = attackersOf(afterPos.board, h.sq, other(them));
    let removable = false;
    for (const a of hitters) if ((rawCapture(afterPos, a) ?? -1) >= 0) removable = true;
    if (!removable && h.gain >= 2) return { sq: h.sq, role: h.role };
  }
  return undefined;
}

export function allMoves(pos: Chess): NormalMove[] {
  const out: NormalMove[] = [];
  for (const [from, dests] of pos.allDests()) {
    const pawn = pos.board.getRole(from) === 'pawn';
    for (const to of dests) {
      if (pawn && (squareRank(to) === 0 || squareRank(to) === 7)) {
        for (const promotion of ['queen', 'knight', 'rook', 'bishop'] as Role[]) out.push({ from, to, promotion });
      } else out.push({ from, to });
    }
  }
  return out;
}

export function mateInOne(pos: Chess): NormalMove | undefined {
  for (const m of allMoves(pos)) {
    if (m.promotion && m.promotion !== 'queen' && m.promotion !== 'knight') continue;
    const p = after(pos, m);
    if (p.isCheck() && p.isCheckmate()) return m;
  }
  return undefined;
}

export type MatePattern = 'couloir' | 'etouffe' | undefined;
export function matePattern(pos: Chess): MatePattern {
  if (!pos.isCheckmate()) return undefined;
  const us = pos.turn;
  const king = pos.board.kingOf(us)!;
  const checkers = attackersOf(pos.board, king, other(us));
  if (checkers.size() !== 1) return undefined;
  const role = pos.board.getRole(checkers.first()!)!;
  const around = kingAttacks(king);
  if (role === 'knight' && around.diff(pos.board[us]).isEmpty()) return 'etouffe';
  const home = us === 'white' ? 0 : 7;
  if ((role === 'rook' || role === 'queen') && squareRank(king) === home && squareRank(checkers.first()!) === home) {
    const front = around.intersect(SquareSet.fromRank(us === 'white' ? 1 : 6));
    if (front.intersect(pos.board[us]).size() >= 2) return 'couloir';
  }
  return undefined;
}

export function material(board: Board, color: Color): number {
  let t = 0;
  for (const r of ['pawn', 'knight', 'bishop', 'rook', 'queen'] as Role[]) t += VALUE[r] * board.pieces(color, r).size();
  return t;
}

export const balance = (board: Board, color: Color): number => material(board, color) - material(board, other(color));

export function counts(board: Board, color: Color): Record<Role, number> {
  const c = {} as Record<Role, number>;
  for (const r of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as Role[]) c[r] = board.pieces(color, r).size();
  return c;
}

export type Phase = 'ouverture' | 'milieu' | 'finale';
/** Phase d'une position, d'après le matériel et le développement. */
export function phaseOf(pos: Chess): Phase {
  const b = pos.board;
  const heavy = b.queen.size() * 9 + b.rook.size() * 5 + (b.knight.size() + b.bishop.size()) * 3;
  if (heavy <= 26 || (b.queen.isEmpty() && heavy <= 32)) return 'finale';
  const homeW = b.white.intersect(b.knight.union(b.bishop)).intersect(SquareSet.fromRank(0)).size();
  const homeB = b.black.intersect(b.knight.union(b.bishop)).intersect(SquareSet.fromRank(7)).size();
  if (pos.fullmoves <= 12 && homeW + homeB >= 3) return 'ouverture';
  if (pos.fullmoves <= 8) return 'ouverture';
  return 'milieu';
}

export function isPassed(board: Board, sq: Square, color: Color): boolean {
  const f = squareFile(sq);
  const r = squareRank(sq);
  for (const p of board.pieces(other(color), 'pawn')) {
    if (Math.abs(squareFile(p) - f) > 1) continue;
    if (color === 'white' ? squareRank(p) > r : squareRank(p) < r) return false;
  }
  return true;
}

export const fileOpen = (board: Board, file: number): boolean => SquareSet.fromFile(file).intersect(board.pawn).isEmpty();
