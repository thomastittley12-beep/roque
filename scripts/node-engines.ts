import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Uci, type UciPort } from '../src/lib/engine/uci';
import { MOVES, TOKENS, decode, encode, type MaiaOut } from '../src/lib/engine/maiaCore';
import { posFromFen } from '../src/lib/chess/core';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function nodeStockfish(): Uci {
  const child = spawn(process.execPath, [path.join(root, 'node_modules/stockfish/bin/stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '';
  let cb: (l: string) => void = () => {};
  child.stdout.on('data', (d) => {
    buf += d;
    const parts = buf.split('\n');
    buf = parts.pop()!;
    parts.forEach((l) => cb(l.trim()));
  });
  const port: UciPort = {
    send: (c) => { child.stdin.write(c + '\n'); },
    onLine: (f) => { cb = f; },
    dispose: () => { child.kill(); },
  };
  return new Uci(port);
}

export async function nodeMaia() {
  const ort = require('onnxruntime-web');
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(readFileSync(path.join(root, 'public/maia/maia3.onnx')), { graphOptimizationLevel: 'basic', executionProviders: ['wasm'] });
  return async (fens: string[], elo: number, foe: number): Promise<MaiaOut[]> => {
    const tokens = new Float32Array(fens.length * TOKENS);
    fens.forEach((f, i) => tokens.set(encode(posFromFen(f)), i * TOKENS));
    const r = await session.run({
      tokens: new ort.Tensor('float32', tokens, [fens.length, 64, 12]),
      elo_self: new ort.Tensor('float32', new Float32Array(fens.length).fill(elo), [fens.length]),
      elo_oppo: new ort.Tensor('float32', new Float32Array(fens.length).fill(foe), [fens.length]),
    });
    return fens.map((f, i) => decode(f, r.logits_move.data.slice(i * MOVES, (i + 1) * MOVES), r.logits_value.data.slice(i * 3, i * 3 + 3)));
  };
}
