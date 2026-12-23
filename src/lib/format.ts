import type { TimeClass } from './db/types';

const DAY = 86_400_000;
export const dayOf = (t: number): number => { const d = new Date(t); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };

export function ago(t: number, now = Date.now()): string {
  const n = dayOf(now) - dayOf(t);
  if (n <= 0) return 'aujourd’hui';
  if (n === 1) return 'hier';
  if (n < 7) return `il y a ${n} jours`;
  const d = new Date(t);
  return d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}
export function until(t: number, now = Date.now()): string {
  const n = dayOf(t) - dayOf(now);
  return t <= now ? 'maintenant' : n <= 0 ? 'plus tard aujourd’hui' : n === 1 ? 'demain' : n < 31 ? `dans ${n} jours` : `dans ${Math.round(n / 30)} mois`;
}
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n > 1 ? many : one}`;
export const dec = (x: number, d = 1): string => x.toFixed(d).replace('.', ',');
export const TIME: Record<TimeClass, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Par jour', classical: 'Classique' };

/** Pendule : minutes et secondes, puis dixièmes sous dix secondes. */
export function clockText(ms: number): string {
  const t = Math.max(0, ms);
  if (t < 10_000) return `0:${(Math.floor(t / 100) / 10).toFixed(1).padStart(4, '0')}`;
  const s = Math.ceil(t / 1000);
  return s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Jours d'affilée avec au moins une activité, en comptant aujourd'hui s'il a commencé. */
export function streak(times: number[], now = Date.now()): { days: number; today: boolean } {
  const set = new Set(times.map(dayOf));
  const t = dayOf(now);
  const today = set.has(t);
  let d = today ? t : t - 1;
  let n = 0;
  while (set.has(d)) { n++; d--; }
  return { days: n, today };
}
