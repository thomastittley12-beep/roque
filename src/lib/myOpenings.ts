import { useEffect, useState } from 'react';
import { INITIAL_FEN, epdOfFen, parseGame } from './chess/core';
import { all } from './db/local';

export interface MoveStat { uci: string; n: number; win: number; draw: number; loss: number }
export type MyBook = Map<string, Map<string, MoveStat>>;

let cache: { size: number; book: Promise<MyBook> } | undefined;
/** Tes propres parties, rangées par position sur les 12 premiers coups. */
async function build(): Promise<MyBook> {
  const games = (await all('games')).filter((g) => g.me && g.result !== '*');
  const book: MyBook = new Map();
  let t0 = performance.now();
  for (const g of games) {
    if (performance.now() - t0 > 12) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
    let p;
    try { p = parseGame(g.pgn); } catch { continue; }
    if (p.startFen !== INITIAL_FEN) continue;
    const score = g.result === '1/2-1/2' ? 'draw' : (g.result === '1-0') === (g.me === 'white') ? 'win' : 'loss';
    p.plies.slice(0, 24).forEach((ply, i) => {
      // Couleur jouée dans la clé : tes chiffres avec les blancs ne se mélangent pas à ceux avec les noirs.
      const key = `${g.me}|${epdOfFen(i ? p.plies[i - 1].fen : p.startFen)}`;
      const at = book.get(key) ?? new Map<string, MoveStat>();
      const s = at.get(ply.uci) ?? { uci: ply.uci, n: 0, win: 0, draw: 0, loss: 0 };
      s.n++; s[score]++;
      at.set(ply.uci, s);
      book.set(key, at);
    });
  }
  return book;
}

export function useMyBook(size: number | undefined): MyBook | undefined {
  const [b, set] = useState<MyBook>();
  useEffect(() => {
    if (size === undefined) return;
    if (cache?.size !== size) cache = { size, book: build() };
    let live = true;
    void cache.book.then((x) => { if (live) set(x); });
    return () => { live = false; };
  }, [size]);
  return b;
}
