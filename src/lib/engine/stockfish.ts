import { Uci, type UciPort } from './uci';

const ENGINE_URL = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`;

function webPort(): UciPort {
  const worker = new Worker(ENGINE_URL);
  return {
    send: (c) => worker.postMessage(c),
    onLine: (cb) => { worker.onmessage = (e) => { if (typeof e.data === 'string') cb(e.data); }; },
    dispose: () => worker.terminate(),
  };
}

let main: Uci | undefined;
/** Moteur partagé pour l'analyse en direct et le coach. */
export function stockfish(): Uci {
  main ??= new Uci(webPort(), 32);
  return main;
}

export const poolSize = (): number => {
  const cores = navigator.hardwareConcurrency || 4;
  const phone = matchMedia('(pointer: coarse)').matches;
  return Math.max(1, Math.min(phone ? 3 : 6, cores - 1));
};

/** Moteurs jetables pour analyser une partie entière. */
export function enginePool(max = poolSize()): { engines: Uci[]; dispose: () => void } {
  const engines = Array.from({ length: Math.min(max, poolSize()) }, () => new Uci(webPort(), 16));
  return { engines, dispose: () => engines.forEach((e) => e.dispose()) };
}
