import { makeSan } from 'chessops/san';
import { legalMove, posFromFen, other } from '../chess/core';
import { explainMove, ideas, isTactical } from '../chess/explain';
import { Teller, showSan } from '../chess/french';
import { stockfish } from '../engine/stockfish';
import { fullLine, type Puzzle, type Solving } from './puzzle';

/** L'idée principale de la solution, en une phrase. */
export function explainSolution(p: Puzzle): string {
  const line = fullLine(p);
  const t = new Teller({ mine: true, p: 3 });
  let best: { text: string; weight: number } | undefined;
  for (let i = 1; i < line.length; i += 2) {
    const pos = posFromFen(line[i - 1].fen);
    const m = legalMove(pos, line[i].uci)!;
    const recapture = line[i - 1].uci.slice(2, 4) === line[i].uci.slice(2, 4) && line[i - 1].san.includes('x');
    const top = ideas(pos, m, { recapture })[0];
    if (!top) continue;
    // Le premier motif tactique raconte mieux le problème que la prise finale.
    const weight = top.weight + (isTactical(top.key) ? 20 : 0) - i;
    if (!best || weight > best.weight) best = { text: `${showSan(makeSan(pos, m))} ${top.say(t)}.`, weight };
  }
  return best?.text ?? '';
}

/** Pourquoi un essai ne marche pas, sans donner la solution. */
export async function explainMiss(before: Solving, uci: string, signal?: AbortSignal): Promise<string> {
  const pos = before.pos;
  const m = legalMove(pos, uci);
  if (!m) return '';
  const fen = before.plies.at(-1)!.fen;
  const next = pos.clone();
  next.play(m);
  if (next.isEnd()) return '';
  const { makeFen } = await import('chessops/fen');
  const e = await stockfish().search(makeFen(next.toSetup()), { nodes: 120_000, signal });
  const s = e.lines[0].score;
  const mover = other(next.turn);
  const losing = mover === 'white' ? s < -80 : s > 80;
  if (!losing) return 'Ce coup est jouable, mais il y a bien plus fort.';
  const x = explainMove({ fen, uci, cls: 'gaffe', mine: true, bestPv: [], replyPv: e.lines[0].pv, before: mover === 'white' ? 300 : -300, after: s });
  return x.text.replace(/\s?Mieux\s:.*$/, '').replace(/^Tes chances passent.*$/, 'Ce coup laisse filer l’avantage.');
}
