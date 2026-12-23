import type { Tag } from './chess/explain';
import type { AttemptRow, GameRow } from './db/types';
import type { Cls } from './review/classes';
import { onChesscom } from './review/rating';

const DRAW = '1/2-1/2';
export const pointsOf = (g: GameRow): number | undefined => (!g.me || g.result === '*' ? undefined : g.result === DRAW ? 0.5 : (g.result === '1-0') === (g.me === 'white') ? 1 : 0);
const mean = (xs: number[]): number | undefined => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

export interface OpeningStat { name: string; n: number; score: number; acc: number }
export interface Stats {
  n: number; wins: number; draws: number; losses: number;
  accuracy: { at: number; value: number; id: string }[];
  avg?: number; level?: number;
  /** Points perdus par coup, en %, dans chaque phase. */
  phases: { phase: 'ouverture' | 'milieu' | 'finale'; loss: number; moves: number }[];
  tags: { tag: Tag; n: number }[];
  classes: { cls: Cls; per: number }[];
  colors: { color: 'white' | 'black'; n: number; score: number; acc: number }[];
  openings: OpeningStat[];
}

/** Tout ce que disent tes parties analysées. */
export function statsOf(all: GameRow[]): Stats {
  const games = all.filter((g) => g.me && g.summary).sort((a, b) => a.playedAt - b.playedAt);
  const pts = games.map(pointsOf);
  const phases = (['ouverture', 'milieu', 'finale'] as const).map((phase) => {
    let loss = 0;
    let moves = 0;
    for (const g of games) for (const p of g.summary!.phases[g.me!]) if (p.phase === phase) { loss += p.loss * p.moves; moves += p.moves; }
    return { phase, loss: moves ? (loss / moves) * 100 : 0, moves };
  });
  const tags = new Map<Tag, number>();
  const cls = new Map<Cls, number>();
  const ops = new Map<string, { n: number; pts: number; acc: number }>();
  games.forEach((g, i) => {
    for (const [t, n] of Object.entries(g.summary!.tags)) tags.set(t as Tag, (tags.get(t as Tag) ?? 0) + n);
    for (const [c, n] of Object.entries(g.summary!.counts[g.me!])) cls.set(c as Cls, (cls.get(c as Cls) ?? 0) + n);
    // On regroupe par famille : « Italienne : variante X » compte avec « Italienne ».
    const name = g.summary!.opening?.name.split(/\s?[:,]/)[0];
    if (name) {
      const o = ops.get(name) ?? { n: 0, pts: 0, acc: 0 };
      o.n++; o.pts += pts[i] ?? 0.5; o.acc += g.summary!.accuracy[g.me!];
      ops.set(name, o);
    }
  });
  const acc = games.map((g) => ({ at: g.playedAt, value: g.summary!.accuracy[g.me!], id: g.id }));
  return {
    n: games.length, wins: pts.filter((p) => p === 1).length, draws: pts.filter((p) => p === 0.5).length, losses: pts.filter((p) => p === 0).length,
    accuracy: acc, avg: mean(acc.map((a) => a.value)), level: mean(games.map((g) => onChesscom(g, g.summary!.rating[g.me!]))), phases,
    tags: [...tags].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n),
    classes: [...cls].map(([c, n]) => ({ cls: c, per: n / Math.max(1, games.length) })),
    colors: (['white', 'black'] as const).map((color) => {
      const mine = games.filter((g) => g.me === color);
      return { color, n: mine.length, score: mean(mine.map((g) => pointsOf(g) ?? 0.5)) ?? 0, acc: mean(mine.map((g) => g.summary!.accuracy[color])) ?? 0 };
    }),
    openings: [...ops].map(([name, o]) => ({ name, n: o.n, score: o.pts / o.n, acc: o.acc / o.n })).sort((a, b) => b.n - a.n),
  };
}

/** Moyenne glissante, pour voir la tendance malgré les hauts et les bas. */
export function smooth(xs: number[], k = 5): number[] {
  return xs.map((_, i) => mean(xs.slice(Math.max(0, i - k + 1), i + 1))!);
}

export function ratingCurve(attempts: AttemptRow[], max = 200): { at: number; value: number }[] {
  const xs = attempts.filter((a) => a.mode === 'classe').sort((a, b) => a.at - b.at).map((a) => ({ at: a.at, value: a.ratingAfter }));
  if (xs.length <= max) return xs;
  const step = (xs.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => xs[Math.round(i * step)]);
}

export function themeRates(attempts: AttemptRow[], min = 4): { theme: string; n: number; rate: number }[] {
  const m = new Map<string, { n: number; ok: number }>();
  for (const a of attempts) for (const t of a.themes) { const x = m.get(t) ?? { n: 0, ok: 0 }; x.n++; if (a.ok) x.ok++; m.set(t, x); }
  return [...m].filter(([, x]) => x.n >= min).map(([theme, x]) => ({ theme, n: x.n, rate: x.ok / x.n }));
}
