import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PosEval } from './review/classify';
import { terminalEval } from './review/analyze';
import { all, get, onChange } from './db/local';
import type { Table, Tables } from './db/types';
import { maiaState, onMaia, type MaiaState } from './engine/maia';
import { stockfish } from './engine/stockfish';
import type { SearchOpts } from './engine/uci';

/** Toutes les lignes d'une table, à jour en continu. */
export function useRows<T extends Table>(t: T): Tables[T][] | undefined {
  const [rows, set] = useState<Tables[T][]>();
  useEffect(() => {
    let live = true;
    const load = () => void all(t).then((r) => { if (live) set(r); });
    load();
    const off = onChange((x) => { if (x === t) load(); });
    return () => { live = false; off(); };
  }, [t]);
  return rows;
}

export function useRow<T extends Table>(t: T, id: string | undefined): { row?: Tables[T]; loaded: boolean } {
  const [s, set] = useState<{ row?: Tables[T]; loaded: boolean; id?: string }>({ loaded: false });
  useEffect(() => {
    let live = true;
    const load = () => { if (id) void get(t, id).then((row) => { if (live) set({ row, loaded: true, id }); }); };
    load();
    const off = onChange((x) => { if (x === t) load(); });
    return () => { live = false; off(); };
  }, [t, id]);
  return s.id === id ? s : { loaded: false };
}

/** Évaluation en direct d'une position. Une nouvelle position annule la précédente. */
export function useEngine(fen: string | undefined, o: Omit<SearchOpts, 'signal' | 'onInfo'>): PosEval | undefined {
  const [e, set] = useState<{ fen: string; e: PosEval }>();
  const key = JSON.stringify(o);
  useEffect(() => {
    if (!fen) return;
    const t = terminalEval(fen);
    if (t) { set({ fen, e: t }); return; }
    const c = new AbortController();
    let last = 0;
    const push = (x: PosEval) => set({ fen, e: x });
    stockfish().search(fen, {
      ...(JSON.parse(key) as SearchOpts), signal: c.signal,
      onInfo: (x) => { const now = performance.now(); if (x.depth >= 6 && now - last > 120) { last = now; push(x); } },
    }).then(push, () => undefined);
    return () => c.abort();
  }, [fen, key]);
  return e && e.fen === fen ? e.e : undefined;
}

export const useMaia = (): MaiaState => useSyncExternalStore(onMaia, maiaState);

export function useInterval(f: () => void, ms: number | null): void {
  const ref = useRef(f);
  ref.current = f;
  useEffect(() => {
    if (ms === null) return;
    const id = setInterval(() => ref.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}

/** Garde l'écran allumé pendant une partie. */
export function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    const ask = () => { if (!document.hidden) navigator.wakeLock.request('screen').then((l) => { lock = l; }, () => undefined); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { document.removeEventListener('visibilitychange', ask); void lock?.release().catch(() => undefined); };
  }, [on]);
}

/** Écran posé par-dessus un autre, qui garde son état : le geste « retour » du téléphone le ferme. Rend la fonction qui ferme. */
export function useLayer(onClose: () => void): () => void {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    history.pushState({ couche: true }, '');
    const f = () => ref.current();
    addEventListener('popstate', f);
    return () => removeEventListener('popstate', f);
  }, []);
  return () => history.back();
}
