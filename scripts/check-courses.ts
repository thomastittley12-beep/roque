/** Vérifie les cours : coups légaux, un seul coup à retenir par position, et aucun coup conseillé qui perd trop. */
import { INITIAL_FEN, epdOfFen, pliesFromSans, plyColor } from '../src/lib/chess/core';
import { COURSES } from '../src/data/courses';
import { expected } from '../src/lib/review/score';
import { nodeStockfish } from './node-engines';

const jobs: { fen: string; after: string; san: string; mine: boolean; where: string }[] = [];
let bad = 0;
for (const c of COURSES) {
  const reply = new Map<string, string>();
  for (const l of c.lines) {
    const plies = pliesFromSans(l.moves.split(' '));
    if (plies.length !== l.moves.split(' ').length) { console.log('!! illégal', c.id, l.name, plies.length); bad++; }
    plies.forEach((p, i) => {
      const fen = i ? plies[i - 1].fen : INITIAL_FEN;
      const mine = plyColor(INITIAL_FEN, i) === c.me;
      if (mine) {
        const k = epdOfFen(fen);
        if (reply.has(k) && reply.get(k) !== p.san) { console.log('!! deux réponses', c.id, l.name, p.san, reply.get(k)); bad++; }
        reply.set(k, p.san);
      }
      jobs.push({ fen, after: p.fen, san: p.san, mine, where: `${c.id} / ${l.name} / ${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'}${p.san}` });
    });
    const last = plies.at(-1)!;
    if (plyColor(INITIAL_FEN, plies.length - 1) !== c.me && !last.san.includes('#')) { console.log('!! finit sur un coup adverse', c.id, l.name); bad++; }
  }
}
// D'abord un passage rapide sur tout, puis un examen plus profond des seuls coups douteux.
const uniq = [...new Map(jobs.filter((j) => j.mine && !j.san.includes('#')).map((j) => [j.fen + j.san, j])).values()];
const engines = [0, 1, 2].map(() => nodeStockfish());
const t0 = Date.now();
async function losses(list: typeof uniq, nodes: number) {
  const fens = [...new Set(list.flatMap((j) => [j.fen, j.after]))];
  const score = new Map<string, number>();
  let next = 0;
  await Promise.all(engines.map(async (e) => { while (next < fens.length) { const f = fens[next++]; score.set(f, (await e.search(f, { nodes })).lines[0].score); } }));
  return list.map((j) => {
    const c = j.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    return { j, a: score.get(j.fen)!, b: score.get(j.after)!, loss: expected(score.get(j.fen)!, c) - expected(score.get(j.after)!, c) };
  });
}
const doubt = (await losses(uniq, 70_000)).filter((x) => x.loss > 0.03);
for (const x of doubt.length ? await losses(doubt.map((d) => d.j), 900_000) : []) {
  if (x.loss > 0.045) { bad++; console.log('!! faible', x.j.where, (x.loss * 100).toFixed(1) + ' %', x.a, x.b); }
}
engines.forEach((e) => e.dispose());
console.log(`${COURSES.length} cours, ${COURSES.reduce((n, c) => n + c.lines.length, 0)} lignes, ${uniq.length} coups vérifiés, ${doubt.length} revus en profondeur, ${((Date.now() - t0) / 1000) | 0} s, ${bad} à corriger`);
process.exit(bad ? 1 : 0);
