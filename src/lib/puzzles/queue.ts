import type { Puzzle } from './puzzle';

/** Problèmes à revoir, passés d'un écran à l'autre. */
let queue: Puzzle[] = [];
export const setQueue = (q: Puzzle[]): void => { queue = q; };
export const getQueue = (): Puzzle[] => queue;
