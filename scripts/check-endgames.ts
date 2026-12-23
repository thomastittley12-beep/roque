/** Vérifie chaque finale avec Stockfish : gagnée ou nulle, comme annoncé. */
import { posFromFen } from '../src/lib/chess/core';
import { ENDGAMES } from '../src/data/endgames';
import { expected, showScore } from '../src/lib/review/score';
import { nodeStockfish } from './node-engines';

const engines = [0, 1, 2].map(() => nodeStockfish());
let bad = 0;
let next = 0;
await Promise.all(engines.map(async (sf) => {
  while (next < ENDGAMES.length) {
    const e = ENDGAMES[next++];
    const pos = posFromFen(e.fen);
    const r = await sf.search(e.fen, { depth: 34, movetime: 3000 });
    const s = expected(r.lines[0].score, e.me);
    const ok = pos.turn === e.me && !!e.idea && (e.goal === 'gagner' ? s > 0.86 : Math.abs(s - 0.5) < 0.13);
    if (!ok) bad++;
    console.log(ok ? 'ok ' : '!! ', e.id.padEnd(20), e.goal, showScore(r.lines[0].score), 'prof', r.depth, r.lines[0].pv.slice(0, 5).join(' '));
  }
}));
engines.forEach((e) => e.dispose());
console.log(bad ? `${bad} à corriger` : 'tout est bon');
process.exit(bad ? 1 : 0);
