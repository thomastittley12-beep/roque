import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';
import type { CardRow } from './db/types';

const f = fsrs({ request_retention: 0.9, maximum_interval: 365, enable_fuzz: true });

export type Srs = CardRow['srs'];
const pack = (c: Card): Srs => ({
  due: c.due.getTime(), stability: c.stability, difficulty: c.difficulty, reps: c.reps, lapses: c.lapses, state: c.state,
  last: c.last_review?.getTime(), steps: c.learning_steps,
});
const unpack = (s: Srs): Card => ({
  ...createEmptyCard(new Date(s.last ?? s.due)), due: new Date(s.due), stability: s.stability, difficulty: s.difficulty, reps: s.reps, lapses: s.lapses,
  state: s.state, last_review: s.last ? new Date(s.last) : undefined, learning_steps: s.steps,
});

export const newSrs = (now = Date.now()): Srs => pack(createEmptyCard(new Date(now)));

/** `ok` : trouvé du premier coup ; `lent` : trouvé avec aide ou hésitation. */
export function review(s: Srs, outcome: 'ok' | 'lent' | 'rate', now = Date.now()): Srs {
  const g = outcome === 'ok' ? Rating.Good : outcome === 'lent' ? Rating.Hard : Rating.Again;
  return pack(f.next(unpack(s), new Date(now), g).card);
}

export const isDue = (c: CardRow, now = Date.now()): boolean => c.srs.due <= now;
