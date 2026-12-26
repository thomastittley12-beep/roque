import { Chess, normalizeMove } from 'chessops/chess';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { makeSquare, makeUci, parseUci, squareRank } from 'chessops/util';
import type { Color, Move, NormalMove, Role, Square } from 'chessops/types';
import { makePgn, parseComment, parsePgn, startingPosition } from 'chessops/pgn';

export { Chess, INITIAL_FEN };
export type { Color, Move, NormalMove, Role, Square };

export interface Ply {
  uci: string;
  san: string;
  /** Position après le coup. */
  fen: string;
  /** Temps restant à la pendule, en secondes. */
  clock?: number;
}

export interface ParsedGame {
  headers: Record<string, string>;
  startFen: string;
  plies: Ply[];
}

export const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

export function posFromFen(fen: string): Chess {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

/** Position écrite sous sa forme habituelle, ou undefined si elle est impossible. Le texte reçu, lui, ne va jamais plus loin. */
export function cleanFen(fen: string): string | undefined {
  const s = parseFen(fen.trim());
  const pos = s.isOk ? Chess.fromSetup(s.value) : undefined;
  return pos?.isOk ? fenOf(pos.value) : undefined;
}

export const fenOf = (pos: Chess): string => makeFen(pos.toSetup());

/** Clé d'une position sans les compteurs de coups. */
export const epdOf = (pos: Chess): string => makeFen(pos.toSetup(), { epd: true });

export const epdOfFen = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

/** UCI standard : le roque s'écrit e1g1, pas e1h1. */
export function uciOf(pos: Chess, move: Move): string {
  if ('from' in move) {
    const piece = pos.board.get(move.from);
    const target = pos.board.get(move.to);
    if (piece?.role === 'king' && target?.color === piece.color) {
      const file = move.to > move.from ? 6 : 2;
      return makeSquare(move.from) + makeSquare(squareRank(move.from) * 8 + file);
    }
  }
  return makeUci(move);
}

/** Coup légal à partir d'un UCI, ou undefined. */
export function legalMove(pos: Chess, uci: string): NormalMove | undefined {
  const parsed = parseUci(uci);
  if (!parsed || !('from' in parsed)) return undefined;
  const move = normalizeMove(pos, parsed) as NormalMove;
  if (!pos.isLegal(move)) return undefined;
  const piece = pos.board.get(move.from);
  const last = squareRank(move.to) === 0 || squareRank(move.to) === 7;
  if (piece?.role === 'pawn' && last && !move.promotion) return undefined;
  return move;
}

export function after(pos: Chess, move: Move): Chess {
  const next = pos.clone();
  next.play(move);
  return next;
}

/** Joue un UCI et rend le demi-coup, ou undefined si le coup est illégal. */
export function playUci(pos: Chess, uci: string): { ply: Ply; pos: Chess } | undefined {
  const move = legalMove(pos, uci);
  if (!move) return undefined;
  const san = makeSan(pos, move);
  const std = uciOf(pos, move);
  const next = after(pos, move);
  return { ply: { uci: std, san, fen: fenOf(next) }, pos: next };
}

export function sanOf(fen: string, uci: string): string {
  const pos = posFromFen(fen);
  const move = legalMove(pos, uci);
  return move ? makeSan(pos, move) : uci;
}

/** SAN d'une suite de coups UCI ; s'arrête au premier coup illégal. */
export function sanLine(fen: string, ucis: string[], max = 99): string[] {
  let pos = posFromFen(fen);
  const out: string[] = [];
  for (const u of ucis.slice(0, max)) {
    const r = playUci(pos, u);
    if (!r) break;
    out.push(r.ply.san);
    pos = r.pos;
  }
  return out;
}

/** Joue une liste de coups SAN depuis une position. */
export function pliesFromSans(sans: string[], startFen = INITIAL_FEN): Ply[] {
  let pos = posFromFen(startFen);
  const out: Ply[] = [];
  for (const san of sans) {
    const move = parseSan(pos, san);
    if (!move) throw new Error(`Coup illégal : ${san} (${fenOf(pos)})`);
    const uci = uciOf(pos, move);
    const clean = makeSan(pos, move);
    pos = after(pos, move);
    out.push({ uci, san: clean, fen: fenOf(pos) });
  }
  return out;
}

export function parseGame(pgn: string): ParsedGame {
  const game = parsePgn(pgn)[0];
  if (!game) throw new Error('PGN vide');
  const headers: Record<string, string> = {};
  for (const [k, v] of game.headers) headers[k] = v;
  const start = startingPosition(game.headers);
  if (start.isErr) throw new Error('Position de départ invalide');
  if (start.value.rules !== 'chess') throw new Error('Variante non prise en charge');
  let pos = start.value as Chess;
  const startFen = fenOf(pos);
  const plies: Ply[] = [];
  for (const node of game.moves.mainline()) {
    const move = parseSan(pos, node.san);
    if (!move) break;
    const uci = uciOf(pos, move);
    const san = makeSan(pos, move);
    pos = after(pos, move);
    const ply: Ply = { uci, san, fen: fenOf(pos) };
    for (const c of node.comments ?? []) {
      const clock = parseComment(c).clock;
      if (clock !== undefined) ply.clock = clock;
    }
    plies.push(ply);
  }
  return { headers, startFen, plies };
}

/** Temps restant après un coup, au format des fichiers PGN. */
function clk(s: number): string {
  const d = Math.round(s * 10);
  return `{[%clk ${Math.floor(d / 36_000)}:${String(Math.floor(d / 600) % 60).padStart(2, '0')}:${((d % 600) / 10).toFixed(1).padStart(4, '0')}]} `;
}

export function buildPgn(headers: Record<string, string>, plies: { san: string; clock?: number }[], startFen = INITIAL_FEN): string {
  const tags = { ...headers };
  if (startFen !== INITIAL_FEN) {
    tags.SetUp = '1';
    tags.FEN = startFen;
  }
  const head = Object.entries(tags)
    .map(([k, v]) => `[${k} "${String(v).replace(/["\\]/g, '')}"]`)
    .join('\n');
  const pos = posFromFen(startFen);
  let n = pos.fullmoves;
  let white = pos.turn === 'white';
  let body = '';
  plies.forEach((p, i) => {
    if (white) body += `${n}. `;
    else if (i === 0 || plies[i - 1].clock !== undefined) body += `${n}... `;
    body += `${p.san} ${p.clock === undefined ? '' : clk(p.clock)}`;
    if (!white) n++;
    white = !white;
  });
  return `${head}\n\n${body}${headers.Result ?? '*'}\n`;
}
void makePgn;

/** Fin de partie : raison et vainqueur, répétition comprise si l'historique est fourni. */
export type EndReason = 'mat' | 'pat' | 'materiel' | 'repetition' | '50coups';
export function gameEnd(pos: Chess, epds: string[] = []): { reason: EndReason; winner?: Color } | undefined {
  if (pos.isCheckmate()) return { reason: 'mat', winner: other(pos.turn) };
  if (pos.isStalemate()) return { reason: 'pat' };
  if (pos.isInsufficientMaterial()) return { reason: 'materiel' };
  if (pos.halfmoves >= 100) return { reason: '50coups' };
  const now = epdOf(pos);
  if (epds.filter((e) => e === now).length >= 3) return { reason: 'repetition' };
  return undefined;
}

export const plyColor = (startFen: string, i: number): Color => {
  const first = startFen.split(' ')[1] === 'b' ? 1 : 0;
  return (i + first) % 2 === 0 ? 'white' : 'black';
};

/** « 12. » ou « 12… » pour le demi-coup i. */
export function moveNumber(startFen: string, i: number): string {
  const [, turn, , , , full] = startFen.split(' ');
  const offset = turn === 'b' ? 1 : 0;
  const n = Number(full || 1) + Math.floor((i + offset) / 2);
  return (i + offset) % 2 === 0 ? `${n}.` : `${n}…`;
}
