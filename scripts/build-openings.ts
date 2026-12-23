/** Construit public/data/ouvertures.json depuis lichess-org/chess-openings (CC0). Usage : tsx scripts/build-openings.ts <dossier des .tsv> */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { INITIAL_FEN, epdOf, pliesFromSans, posFromFen } from '../src/lib/chess/core';
import { hashEpd } from '../src/lib/chess/hash';
import { frenchOpening } from './openings-fr';

const dir = process.argv[2];
const names: string[] = [];
const nameIdx = new Map<string, number>();
const pos = new Map<string, { n: number; lines: number; len: number }>();
let lines = 0;
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  for (const row of readFileSync(path.join(dir, `${f}.tsv`), 'utf8').split('\n').slice(1)) {
    const [eco, name, pgn] = row.split('\t');
    if (!pgn) continue;
    lines++;
    const label = `${eco}|${frenchOpening(name)}`;
    let idx = nameIdx.get(label);
    if (idx === undefined) { idx = names.push(label) - 1; nameIdx.set(label, idx); }
    const plies = pliesFromSans(pgn.trim().split(/\s+/).filter((t) => !/^\d+\.+$/.test(t)));
    plies.forEach((p, i) => {
      const h = hashEpd(epdOf(posFromFen(p.fen)));
      const cur = pos.get(h) ?? { n: -1, lines: 0, len: 99 };
      cur.lines++;
      // Une position nommée par la ligne la plus courte garde ce nom.
      if (i === plies.length - 1 && (cur.n < 0 || plies.length < cur.len)) { cur.n = idx!; cur.len = plies.length; }
      pos.set(h, cur);
    });
  }
}
pos.set(hashEpd(epdOf(posFromFen(INITIAL_FEN))), { n: -1, lines, len: 0 });
const flat = [...pos].map(([h, v]) => `${h},${v.n < 0 ? '' : v.n.toString(36)},${v.lines.toString(36)}`).join(';');
const out = path.resolve('public/data/ouvertures.json');
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ names, pos: flat }));
console.log(`${lines} lignes, ${names.length} noms, ${pos.size} positions, ${(JSON.stringify({ names, pos: flat }).length / 1024) | 0} Ko`);
if (process.argv[3]) console.log(names.filter((_, i) => i % Number(process.argv[3]) === 7).join('\n'));
