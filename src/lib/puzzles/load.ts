import type { Puzzle } from './puzzle';

/** Forme compacte des fichiers : [id, fen, coups, classement, thèmes]. */
export type Packed = [string, string, string, number, number[]];
export interface PuzzleIndex {
  v: number;
  themes: string[];
  /** Tranches de classement : bands[i] couvre [from, from + step). */
  from: number;
  step: number;
  bands: number[];
  theme: Record<string, number>;
  rush: number;
  daily: number;
  total: number;
}

const base = `${import.meta.env.BASE_URL}puzzles/`;
const memo = new Map<string, Promise<unknown>>();
function load<T>(path: string): Promise<T> {
  let p = memo.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(base + path).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error())))
      .catch(() => { throw new Error('Vérifie ta connexion. Hors ligne, seuls les problèmes déjà ouverts sont disponibles.'); });
    p.catch(() => memo.delete(path));
    memo.set(path, p);
    if (memo.size > 14) memo.delete([...memo.keys()][1]);
  }
  return p;
}

export const puzzleIndex = (): Promise<PuzzleIndex> => load<PuzzleIndex>('index.json');
const unpack = (idx: PuzzleIndex, p: Packed): Puzzle => ({ id: p[0], fen: p[1], moves: p[2].split(' '), rating: p[3], themes: p[4].map((i) => idx.themes[i]) });
const pick = <T,>(xs: T[], rnd: () => number): T => xs[Math.floor(rnd() * xs.length)];

/** Un problème proche d'un niveau, jamais vu si possible. */
export async function nearRating(rating: number, seen: Set<string>, rnd = Math.random): Promise<Puzzle> {
  const idx = await puzzleIndex();
  const top = idx.bands.length - 1;
  const want = Math.max(0, Math.min(top, Math.floor((rating + (rnd() - 0.5) * 120 - idx.from) / idx.step)));
  for (let d = 0; d <= top; d++) {
    for (const b of d ? [want - d, want + d] : [want]) {
      if (b < 0 || b > top || !idx.bands[b]) continue;
      const start = Math.floor(rnd() * idx.bands[b]);
      for (let k = 0; k < idx.bands[b]; k++) {
        const file = await load<Packed[]>(`n${b}-${(start + k) % idx.bands[b]}.json`);
        const fresh = file.filter((p) => !seen.has(p[0]));
        if (fresh.length) return unpack(idx, pick(fresh, rnd));
      }
    }
  }
  return unpack(idx, pick(await load<Packed[]>(`n${want}-0.json`), rnd));
}

/** Problèmes d'un ou plusieurs thèmes, dans une fourchette de niveau. */
export async function byThemes(themes: string[], min: number, max: number, seen: Set<string>): Promise<Puzzle[]> {
  const idx = await puzzleIndex();
  const files = await Promise.all(themes.filter((t) => Object.hasOwn(idx.theme, t)).map((t) => load<Packed[]>(`t-${t}.json`)));
  const uniq = new Map<string, Puzzle>();
  files.flat().forEach((p) => { if (p[3] >= min && p[3] < max) uniq.set(p[0], unpack(idx, p)); });
  const list = [...uniq.values()];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list.sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)));
}

/** Suite de problèmes de plus en plus difficiles, pour les courses. */
export async function rushPack(n?: number): Promise<Puzzle[]> {
  const idx = await puzzleIndex();
  const pack = await load<Packed[]>(`r${n ?? Math.floor(Math.random() * idx.rush)}.json`);
  return pack.map((p) => unpack(idx, p));
}

export const dayNumber = (d = new Date()): number => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

/** Le même toute la journée, choisi autour de ton niveau (par paliers de 200, pour ne pas changer en cours de route). */
export async function dailyPuzzle(rating = 1200, day = dayNumber()): Promise<Puzzle> {
  const idx = await puzzleIndex();
  const level = Math.max(1000, Math.min(1600, Math.round(rating / 200) * 200));
  const list = (await load<Packed[]>('jour.json')).filter((p) => Math.abs(p[3] - level) <= 110);
  return unpack(idx, list[((day % list.length) + list.length) % list.length]);
}
