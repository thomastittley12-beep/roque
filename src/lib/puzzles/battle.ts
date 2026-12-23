import type { Bot } from '../coach/bots';
import type { Puzzle } from './puzzle';

export interface Rival { bot: Bot; elo: number; events: { at: number; ok: boolean }[] }

/** Parcours crédible d'un adversaire : plus c'est dur pour son niveau, plus il est lent et se trompe. */
export function simulate(pack: Pick<Puzzle, 'rating' | 'moves'>[], elo: number, bot: Bot, seconds: number, rnd: () => number = Math.random): Rival {
  const events: Rival['events'] = [];
  let t = 1;
  let strikes = 0;
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  for (const p of pack) {
    // En vitesse, on joue un peu en dessous de son classement.
    const gap = (p.rating - (elo - 80)) / 400;
    const chance = Math.min(0.975, 1 / (1 + Math.pow(10, gap)) + 0.08);
    t += (2.2 + 1.6 * (p.moves.length / 2) + 4.5 * Math.exp(gap)) * Math.exp(0.35 * gauss());
    if (t > seconds) break;
    const ok = rnd() < chance;
    events.push({ at: t, ok });
    if (!ok && ++strikes >= 3) break;
  }
  return { bot, elo, events };
}
