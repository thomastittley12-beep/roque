/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { MOVES, TOKENS } from './maiaCore';

const CACHE = 'roque-modeles-v1';
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };

let session: ort.InferenceSession | undefined;

/** Télécharge le modèle une seule fois et le garde dans le navigateur. */
async function loadModel(url: string, size: number): Promise<ArrayBuffer> {
  const cache = await caches.open(CACHE).catch(() => undefined);
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Téléchargement impossible (${res.status})`);
  const reader = res.body.getReader();
  const buf = new Uint8Array(size);
  let n = 0;
  let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > size) throw new Error('Fichier du modèle inattendu');
    buf.set(value, n);
    n += value.length;
    if (n - last > size / 60) {
      last = n;
      postMessage({ type: 'progress', value: n / size });
    }
  }
  if (n !== size) throw new Error('Téléchargement incomplet');
  await cache?.put(url, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => undefined);
  return buf.buffer;
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      const model = await loadModel(m.url, m.size);
      postMessage({ type: 'progress', value: 1 });
      session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' });
      postMessage({ type: 'ready' });
    } else if (m.type === 'run') {
      if (!session) throw new Error('Modèle non chargé');
      const n = m.n as number;
      const r = await session.run({
        tokens: new ort.Tensor('float32', m.tokens as Float32Array, [n, TOKENS / 12, 12]),
        elo_self: new ort.Tensor('float32', m.self as Float32Array, [n]),
        elo_oppo: new ort.Tensor('float32', m.oppo as Float32Array, [n]),
      });
      const logits = (r.logits_move.data as Float32Array).slice(0, n * MOVES);
      const value = (r.logits_value.data as Float32Array).slice(0, n * 3);
      postMessage({ type: 'result', id: m.id, logits, value }, [logits.buffer, value.buffer]);
    }
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: err instanceof Error ? err.message : String(err) });
  }
};
