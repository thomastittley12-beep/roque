import { create } from 'zustand';
import { get } from '../db/local';
import { settings, toast } from '../state';
import { plural } from '../format';
import { reviewGame } from './service';

interface Queue { ids: string[]; current?: string; done: number; total: number; p: number }
const IDLE: Queue = { ids: [], current: undefined, done: 0, total: 0, p: 0 };

/** Analyse plusieurs parties à la suite, pendant que tu fais autre chose. */
export const useQueue = create<Queue>(() => ({ ...IDLE }));
let running: AbortController | undefined;

export function analyzeAll(ids: string[]): void {
  const q = useQueue.getState();
  const add = ids.filter((i) => i !== q.current && !q.ids.includes(i));
  if (!add.length) return;
  useQueue.setState({ ids: [...q.ids, ...add], total: q.total + add.length });
  if (!running) void run();
}

export function stopAnalysis(): void {
  running?.abort();
}

async function run(): Promise<void> {
  const c = new AbortController();
  running = c;
  let failed = 0;
  let ok = 0;
  while (!c.signal.aborted) {
    const [id, ...rest] = useQueue.getState().ids;
    if (!id) break;
    useQueue.setState({ ids: rest, current: id, p: 0 });
    try {
      const g = await get('games', id);
      if (g?.me && !g.summary) { await reviewGame(g, { preset: settings().analysis, signal: c.signal, onProgress: (p) => useQueue.setState({ p }) }); ok++; }
    } catch {
      if (!c.signal.aborted) failed++;
    }
    useQueue.setState((s) => ({ done: s.done + 1 }));
  }
  running = undefined;
  useQueue.setState({ ...IDLE });
  if (ok || failed) toast(failed ? `${plural(ok, 'partie analysée', 'parties analysées')}, ${plural(failed, 'échec')}` : plural(ok, 'partie analysée', 'parties analysées'), failed ? 'erreur' : 'ok');
}
