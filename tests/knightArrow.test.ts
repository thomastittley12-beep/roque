import { expect, test } from 'vitest';
import { knightPath } from '../src/components/knightArrow';

/** Même calcul que chessground : la ligne s'arrête un peu avant le centre de la case visée. */
const line = (dx: number, dy: number, m = 10 / 64) => {
  const a = Math.atan2(dy, dx);
  return knightPath(.5, .5, .5 + dx - Math.cos(a) * m, .5 + dy - Math.sin(a) * m);
};

test('un saut de cavalier donne un L, le grand côté d’abord', () => {
  expect(line(1, -2)).toBe('M0.5,0.5 V-1.5 H1.34375');
  expect(line(-2, 1)).toBe('M0.5,0.5 H-1.5 V1.34375');
  expect(line(-1, 2, 20 / 64)).toBe('M0.5,0.5 V2.5 H-0.1875');
});

test('seuls les huit sauts du cavalier sont pliés', () => {
  for (const m of [10 / 64, 20 / 64]) for (let x = -7; x <= 7; x++) for (let y = -7; y <= 7; y++) {
    if (x || y) expect(!!line(x, y, m), `${x},${y}`).toBe(Math.abs(x * y) === 2);
  }
});
