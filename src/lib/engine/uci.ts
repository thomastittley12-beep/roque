import { mateScore, type Score } from '../review/score';
import type { LineEval, PosEval } from '../review/classify';

/** Ce qu'il faut pour parler à un moteur UCI, que ce soit un Web Worker ou Node. */
export interface UciPort {
  send(cmd: string): void;
  onLine(cb: (line: string) => void): void;
  dispose(): void;
}

export interface SearchOpts {
  depth?: number;
  nodes?: number;
  movetime?: number;
  multipv?: number;
  /** Appelé à chaque profondeur terminée. */
  onInfo?: (e: PosEval) => void;
  signal?: AbortSignal;
}

interface Job {
  fen: string;
  opts: SearchOpts;
  resolve: (e: PosEval) => void;
  reject: (e: unknown) => void;
}

export function parseInfo(line: string, whiteToMove: boolean): { depth: number; pv: number; line: LineEval } | undefined {
  if (!line.startsWith('info ') || !line.includes(' pv ') || line.includes('bound')) return undefined;
  const t = line.split(' ');
  const num = (k: string) => { const i = t.indexOf(k); return i < 0 ? undefined : Number(t[i + 1]); };
  const cp = num('cp');
  const mate = num('mate');
  let score: Score;
  if (mate !== undefined) score = mateScore(mate);
  else if (cp !== undefined) score = cp;
  else return undefined;
  return {
    depth: num('depth') ?? 0,
    pv: num('multipv') ?? 1,
    line: { score: whiteToMove ? score : -score, pv: t.slice(t.indexOf('pv') + 1) },
  };
}

export class Uci {
  private queue: Job[] = [];
  private job?: Job;
  private lines: LineEval[] = [];
  private depth = 0;
  private multipv = 0;
  private stopping = false;
  private dead = false;
  readonly ready: Promise<void>;

  constructor(private port: UciPort, hash = 16) {
    this.ready = new Promise((resolve) => {
      port.onLine((l) => {
        if (l === 'uciok') {
          port.send(`setoption name Hash value ${hash}`);
          port.send('isready');
        } else if (l === 'readyok') resolve();
        else this.handle(l);
      });
    });
    port.send('uci');
    this.ready.then(() => this.pump());
  }

  search(fen: string, opts: SearchOpts): Promise<PosEval> {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(new Error('Moteur arrêté'));
      if (opts.signal?.aborted) return reject(new DOMException('Annulé', 'AbortError'));
      const job: Job = { fen, opts, resolve, reject };
      opts.signal?.addEventListener('abort', () => this.cancel(job), { once: true });
      this.queue.push(job);
      this.ready.then(() => this.pump());
    });
  }

  private cancel(job: Job) {
    const i = this.queue.indexOf(job);
    if (i >= 0) {
      this.queue.splice(i, 1);
      job.reject(new DOMException('Annulé', 'AbortError'));
    } else if (this.job === job && !this.stopping) {
      this.stopping = true;
      this.port.send('stop');
    }
  }

  private pump() {
    if (this.job || !this.queue.length || this.dead) return;
    const job = this.queue.shift()!;
    this.job = job;
    this.lines = [];
    this.depth = 0;
    this.stopping = false;
    const mpv = job.opts.multipv ?? 1;
    if (mpv !== this.multipv) {
      this.multipv = mpv;
      this.port.send(`setoption name MultiPV value ${mpv}`);
    }
    this.port.send(`position fen ${job.fen}`);
    const { depth, nodes, movetime } = job.opts;
    let go = 'go';
    if (depth) go += ` depth ${depth}`;
    if (nodes) go += ` nodes ${nodes}`;
    if (movetime) go += ` movetime ${movetime}`;
    this.port.send(go === 'go' ? 'go depth 12' : go);
  }

  private handle(l: string) {
    const job = this.job;
    if (!job) return;
    if (l.startsWith('bestmove')) {
      this.job = undefined;
      if (this.stopping) job.reject(new DOMException('Annulé', 'AbortError'));
      else if (!this.lines[0]) job.reject(new Error(`Aucune évaluation : ${job.fen}`));
      else job.resolve({ lines: this.lines.filter(Boolean), depth: this.depth });
      this.pump();
      return;
    }
    const info = parseInfo(l, job.fen.split(' ')[1] === 'w');
    if (!info || this.stopping) return;
    this.lines[info.pv - 1] = info.line;
    this.depth = info.depth;
    if (job.opts.onInfo && info.pv === Math.min(this.multipv, this.lines.length)) {
      job.opts.onInfo({ lines: this.lines.filter(Boolean).slice(), depth: this.depth });
    }
  }

  dispose() {
    this.dead = true;
    const gone = new DOMException('Annulé', 'AbortError');
    this.job?.reject(gone);
    this.queue.forEach((j) => j.reject(gone));
    this.queue = [];
    this.job = undefined;
    this.port.dispose();
  }
}
