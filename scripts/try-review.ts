/** Joue des parties entre deux Maia de bas niveau, les analyse et affiche les explications. */
import { INITIAL_FEN, posFromFen, playUci, gameEnd, epdOf, moveNumber, plyColor, type Ply } from '../src/lib/chess/core';
import { sample } from '../src/lib/engine/maiaCore';
import { buildReview, contextFor, evaluateAll } from '../src/lib/review/analyze';
import { explainMove } from '../src/lib/chess/explain';
import { CLASSES } from '../src/lib/review/classes';
import { showScore } from '../src/lib/review/score';
import { nodeMaia, nodeStockfish } from './node-engines';

const [eloW, eloB, seed0] = [Number(process.argv[2] ?? 900), Number(process.argv[3] ?? 1000), Number(process.argv[4] ?? 1)];
let seed = seed0;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const maia = await nodeMaia();
let pos = posFromFen(INITIAL_FEN);
const plies: Ply[] = [];
const epds = [epdOf(pos)];
const t0 = performance.now();
while (plies.length < 90 && !gameEnd(pos, epds)) {
  const fen = plies.at(-1)?.fen ?? INITIAL_FEN;
  const [me, foe] = pos.turn === 'white' ? [eloW, eloB] : [eloB, eloW];
  const [out] = await maia([fen], me, foe);
  const r = playUci(pos, sample(fen, out, { temperature: 0.8, topP: 0.97 }, rnd))!;
  plies.push(r.ply); pos = r.pos; epds.push(epdOf(pos));
}
const t1 = performance.now();
const engines = [0, 1, 2].map(() => nodeStockfish());
const fens = [INITIAL_FEN, ...plies.map((p) => p.fen)];
const evals = await evaluateAll(fens, engines, { nodes: 150000 });
const t2 = performance.now();
const rev = buildReview({ startFen: INITIAL_FEN, plies, evals, ratings: { white: eloW, black: eloB } });
const t3 = performance.now();
plies.forEach((p, i) => {
  const mine = plyColor(INITIAL_FEN, i) === 'white';
  const m = rev.moves[i];
  const e = explainMove(contextFor(INITIAL_FEN, plies, rev.evals, i, m.cls, mine));
  console.log(`${moveNumber(INITIAL_FEN, i)}${p.san} [${CLASSES[m.cls].label} ${(m.loss * 100).toFixed(0)}%] ${showScore(rev.evals[i + 1].s)} | ${e.text}${m.tags ? ' #' + m.tags.join(',') : ''}`);
});
console.log('précision', rev.accuracy, `parties ${(t1 - t0 | 0)}ms, analyse ${(t2 - t1 | 0)}ms (${fens.length} positions, prof. ~${Math.round(evals.reduce((s, e) => s + Math.min(e.depth, 30), 0) / evals.length)}), explications ${(t3 - t2 | 0)}ms`);
engines.forEach((e) => e.dispose());
process.exit(0);
