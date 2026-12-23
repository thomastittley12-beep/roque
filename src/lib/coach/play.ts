import { INITIAL_FEN, after, posFromFen, uciOf } from '../chess/core';
import { allMoves, hangingPieces } from '../chess/tactics';
import { maiaMoves } from '../engine/maia';
import { sample, type Style } from '../engine/maiaCore';
import { stockfish } from '../engine/stockfish';
import { expected } from '../review/score';

export interface Foe { elo: number; style: Style; engine?: boolean }

/** Coup de l'adversaire : Maia imite un humain de ce niveau, Stockfish joue pour gagner. */
export async function opponentMove(fen: string, foe: Foe, myElo: number, signal?: AbortSignal): Promise<string> {
  if (foe.engine) return (await stockfish().search(fen, { movetime: 700, signal })).lines[0].pv[0];
  try {
    const out = await maiaMoves(fen, foe.elo, myElo);
    if (signal?.aborted) throw new DOMException('Annulé', 'AbortError');
    const pick = sample(fen, out, foe.style);
    // Sous 600, un vrai débutant laisse parfois une pièce en prise.
    if (foe.elo <= 600 && Math.random() < 0.12) return clumsy(fen) ?? pick;
    return pick;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    return weakStockfish(fen, foe.elo, signal);
  }
}

function clumsy(fen: string): string | undefined {
  const pos = posFromFen(fen);
  const bad = allMoves(pos).filter((m) => {
    const h = hangingPieces(after(pos, m), pos.turn)[0];
    return h && h.gain >= 2 && h.gain <= 5;
  });
  return bad.length ? uciOf(pos, bad[Math.floor(Math.random() * bad.length)]) : undefined;
}

/** Remplaçant quand Maia ne peut pas se charger : Stockfish choisit parmi ses 5 meilleurs coups. */
async function weakStockfish(fen: string, elo: number, signal?: AbortSignal): Promise<string> {
  const pos = posFromFen(fen);
  const e = await stockfish().search(fen, { depth: elo < 1000 ? 4 : elo < 1600 ? 7 : 11, multipv: 5, signal });
  const best = expected(e.lines[0].score, pos.turn);
  const heat = Math.max(0.015, 0.16 * Math.exp(-(elo - 600) / 600));
  const w = e.lines.map((l) => Math.exp(-(best - expected(l.score, pos.turn)) / heat));
  let x = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return e.lines[i].pv[0]; }
  return e.lines[0].pv[0];
}

/** Temps de réflexion crédible, pour ne pas répondre comme une machine. */
export const thinkTime = (ply: number): number => (ply < 8 ? 350 : 500) + Math.random() * 700;

export const isStart = (fen: string): boolean => fen === INITIAL_FEN;
