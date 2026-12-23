import { posFromFen } from '../chess/core';
import { MOVES, decode, encode, type MaiaOut } from './maiaCore';

const URL_ = `${import.meta.env.BASE_URL}maia/maia3.onnx`;
export const MAIA_BYTES = 45683801;

export type MaiaState = { status: 'vide' | 'chargement' | 'pret' | 'erreur'; progress: number; error?: string };
let state: MaiaState = { status: 'vide', progress: 0 };
const listeners = new Set<() => void>();
const set = (s: Partial<MaiaState>) => { state = { ...state, ...s }; listeners.forEach((f) => f()); };
export const maiaState = (): MaiaState => state;
export const onMaia = (f: () => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

let worker: Worker | undefined;
let loading: Promise<void> | undefined;
let nextId = 1;
const pending = new Map<number, { resolve: (r: { logits: Float32Array; value: Float32Array }) => void; reject: (e: Error) => void }>();

/** Charge Maia (46 Mo la première fois, puis depuis le navigateur). */
export function loadMaia(): Promise<void> {
  if (loading) return loading;
  set({ status: 'chargement', progress: 0, error: undefined });
  loading = new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./maia.worker.ts', import.meta.url), { type: 'module' });
    worker = w;
    const fail = (message: string) => {
      set({ status: 'erreur', error: message });
      pending.forEach((p) => p.reject(new Error(message)));
      pending.clear();
      w.terminate();
      worker = undefined;
      loading = undefined;
      reject(new Error(message));
    };
    w.onerror = (e) => fail(e.message || 'Maia ne démarre pas sur ce navigateur');
    w.onmessage = ({ data: m }) => {
      if (m.type === 'progress') set({ progress: m.value });
      else if (m.type === 'ready') { set({ status: 'pret', progress: 1 }); resolve(); }
      else if (m.type === 'result') { pending.get(m.id)?.resolve(m); pending.delete(m.id); }
      else if (m.type === 'error') {
        if (m.id === undefined) fail(m.message);
        else { pending.get(m.id)?.reject(new Error(m.message)); pending.delete(m.id); }
      }
    };
    w.postMessage({ type: 'load', url: new URL(URL_, location.href).href, size: MAIA_BYTES });
  });
  return loading;
}

/** Coups humains probables dans une position, pour un niveau donné. */
export async function maiaMoves(fen: string, elo: number, foe = elo): Promise<MaiaOut> {
  await loadMaia();
  const id = nextId++;
  const res = await new Promise<{ logits: Float32Array; value: Float32Array }>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({
      type: 'run', id, n: 1, tokens: encode(posFromFen(fen)), self: new Float32Array([elo]), oppo: new Float32Array([foe]),
    });
  });
  return decode(fen, res.logits.subarray(0, MOVES), res.value);
}

/** Efface le modèle de cet appareil ; il se retéléchargera au besoin. */
export async function dropMaia(): Promise<void> {
  worker?.terminate();
  worker = undefined;
  loading = undefined;
  pending.forEach((p) => p.reject(new Error('Modèle effacé')));
  pending.clear();
  await caches.delete('roque-modeles-v1');
  set({ status: 'vide', progress: 0, error: undefined });
}
