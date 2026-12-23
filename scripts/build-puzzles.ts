/**
 * Prépare les problèmes à partir de la base publique de Lichess (CC0).
 * Usage : tsx scripts/build-puzzles.ts <lichess_db_puzzle.csv[.zst]> [--essai]
 */
import { createReadStream, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import * as zlib from 'node:zlib';
import type { Packed, PuzzleIndex } from '../src/lib/puzzles/load';
import { THEMES } from '../src/lib/puzzles/themes';
import { posFromFen, playUci } from '../src/lib/chess/core';

const [file, flag] = process.argv.slice(2);
const trial = flag === '--essai';
const OUT = 'public/puzzles';
const FROM = 400;
const STEP = 100;
const BANDS = 24;
const PER_FILE = 400;
const FILES = 6;
const PER_THEME = 70;
const RUSH = trial ? 2 : 80;
const DAILY = 730;

let seed = 20260722;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
/** Échantillon uniforme de taille fixe, en une seule lecture. */
class Pool {
  list: Packed[] = [];
  n = 0;
  constructor(readonly cap: number) {}
  add(p: Packed) {
    this.n++;
    if (this.list.length < this.cap) this.list.push(p);
    else { const k = Math.floor(rnd() * this.n); if (k < this.cap) this.list[k] = p; }
  }
}
const names = Object.keys(THEMES);
const idx = new Map(names.map((t, i) => [t, i]));
const bands = Array.from({ length: BANDS }, () => new Pool(PER_FILE * FILES));
const rush = Array.from({ length: BANDS }, () => new Pool(RUSH * 5));
const daily = new Pool(DAILY);
const themes = new Map<string, Pool[]>();

const raw = createReadStream(file, { highWaterMark: 1 << 20 });
const input = file.endsWith('.zst') ? raw.pipe((zlib as unknown as { createZstdDecompress(): NodeJS.ReadWriteStream }).createZstdDecompress()) : raw;
let read = 0;
let kept = 0;
const t0 = Date.now();
for await (const line of createInterface({ input, crlfDelay: Infinity })) {
  if (!read++ && line.startsWith('PuzzleId')) continue;
  const c = line.split(',');
  const [id, fen, moves, rating, rd, pop, plays, tags] = c;
  if (!trial && (Number(pop) < 88 || Number(plays) < 400 || Number(rd) > 95)) continue;
  const r = Number(rating);
  if (!(r > 0) || !moves) continue;
  kept++;
  const ts = tags.split(' ').map((t) => idx.get(t)).filter((x): x is number => x !== undefined);
  const p: Packed = [id, fen, moves, r, ts];
  const b = Math.max(0, Math.min(BANDS - 1, Math.floor((r - FROM) / STEP)));
  bands[b].add(p);
  if (moves.split(' ').length <= 10) rush[b].add(p);
  if (trial || (r >= 900 && r <= 1700 && moves.split(' ').length >= 4 && Number(pop) >= 94)) daily.add(p);
  for (const t of ts) {
    let ps = themes.get(names[t]);
    if (!ps) themes.set(names[t], ps = Array.from({ length: 10 }, () => new Pool(PER_THEME)));
    ps[Math.max(0, Math.min(9, Math.floor((r - 400) / 200)))].add(p);
  }
}

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (/^(index|jour|[nt]?[a-zA-Z0-9-]+)\.json$/.test(f)) rmSync(`${OUT}/${f}`);
let bytes = 0;
const save = (name: string, data: unknown) => { const s = JSON.stringify(data); bytes += s.length; writeFileSync(`${OUT}/${name}.json`, s); };
const shuffle = <T,>(xs: T[]): T[] => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; };

const sizes = bands.map((pool, b) => {
  const list = shuffle(pool.list);
  const n = Math.ceil(list.length / PER_FILE);
  for (let k = 0; k < n; k++) save(`n${b}-${k}`, list.slice(k * PER_FILE, (k + 1) * PER_FILE));
  return n;
});
const count: Record<string, number> = {};
for (const [t, pools] of themes) {
  const list = pools.flatMap((p) => p.list).sort((a, b) => a[3] - b[3]);
  count[t] = list.length;
  save(`t-${t}`, list);
}
// Une course monte doucement : deux ou trois problèmes par palier de 40 points au début, un seul ensuite.
const flat = rush.flatMap((p) => p.list).sort((a, b) => a[3] - b[3]);
for (let k = 0; k < RUSH; k++) {
  const used = new Set<string>();
  const pack: Packed[] = [];
  for (let i = 0; i < (trial ? 24 : 75); i++) {
    const want = trial ? 0 : 420 + i * 22 + Math.max(0, i - 45) * 12;
    let pick: Packed | undefined;
    if (trial) pick = flat[(i * 3 + k) % flat.length];
    else {
      const near = flat.filter((p) => Math.abs(p[3] - want) < 45 && !used.has(p[0]));
      pick = near[Math.floor(rnd() * near.length)];
    }
    if (pick && !used.has(pick[0])) { used.add(pick[0]); pack.push(pick); }
  }
  save(`r${k}`, pack.sort((a, b) => a[3] - b[3]));
}
save('jour', shuffle(daily.list));
const total = new Set([...bands.flatMap((p) => p.list), ...[...themes.values()].flatMap((ps) => ps.flatMap((p) => p.list)), ...flat, ...daily.list].map((p) => p[0])).size;
save('index', { v: 1, themes: names, from: FROM, step: STEP, bands: sizes, theme: count, rush: RUSH, daily: daily.list.length, total } satisfies PuzzleIndex);

// Contrôle : chaque ligne d'un échantillon doit se jouer jusqu'au bout.
let bad = 0;
for (const p of shuffle([...bands.flatMap((x) => x.list)]).slice(0, 3000)) {
  let pos = posFromFen(p[1]);
  for (const m of p[2].split(' ')) { const r = playUci(pos, m); if (!r) { bad++; break; } pos = r.pos; }
}
console.log(`${read} lignes lues, ${kept} retenues, ${total} gardées, ${(bytes / 1e6).toFixed(1)} Mo, ${bad} illisibles, ${((Date.now() - t0) / 1000) | 0} s`);
console.log('tranches', bands.map((b) => b.list.length).join(' '));
console.log('thèmes', Object.entries(count).map(([t, n]) => `${t}:${n}`).join(' '));
process.exit(bad ? 1 : 0);
