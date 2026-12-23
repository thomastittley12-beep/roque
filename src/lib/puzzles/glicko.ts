/** Glicko-2 (Mark Glickman), une partie par période. */
export interface Glicko { rating: number; rd: number; vol: number }
const SCALE = 173.7178;
const TAU = 0.5;

export function glicko(p: Glicko, opp: { rating: number; rd: number }, score: 0 | 1, tau = TAU): Glicko {
  return glickoPeriod(p, [{ ...opp, score }], tau);
}

export function glickoPeriod(p: Glicko, games: { rating: number; rd: number; score: number }[], tau = TAU): Glicko {
  const mu = (p.rating - 1500) / SCALE;
  const phi = p.rd / SCALE;
  let vInv = 0;
  let sum = 0;
  for (const o of games) {
    const muJ = (o.rating - 1500) / SCALE;
    const phiJ = o.rd / SCALE;
    const g = 1 / Math.sqrt(1 + (3 * phiJ * phiJ) / (Math.PI * Math.PI));
    const E = 1 / (1 + Math.exp(-g * (mu - muJ)));
    vInv += g * g * E * (1 - E);
    sum += g * (o.score - E);
  }
  const v = 1 / vInv;
  const delta = v * sum;
  const a = Math.log(p.vol * p.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = phi * phi + v + ex;
    return (ex * (delta * delta - d)) / (2 * d * d) - (x - a) / (tau * tau);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * tau) < 0) k++;
    B = a - k * tau;
  }
  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > 1e-6) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C;
    fB = fC;
  }
  const vol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + vol * vol);
  const phiN = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muN = mu + phiN * phiN * sum;
  return { rating: muN * SCALE + 1500, rd: phiN * SCALE, vol };
}

/** Temps visé pour un problème, en secondes. */
export const targetTime = (moves: number, rating: number): number => Math.round(8 + 6 * moves + Math.max(0, rating - 800) / 40);

export interface PuzzleResult { next: Glicko; delta: number; bonus: number }

/** Classement après un problème. Résoudre vite rapporte jusqu'à un tiers de points en plus. */
export function ratePuzzle(p: Glicko, puzzle: { rating: number; moves: number }, ok: boolean, ms: number): PuzzleResult {
  const next = glicko(p, { rating: puzzle.rating, rd: 80 }, ok ? 1 : 0);
  // Le classement reste vivant : il ne se fige jamais complètement.
  next.rd = Math.max(65, next.rd);
  let bonus = 0;
  if (ok) {
    const t = targetTime(puzzle.moves, puzzle.rating) * 1000;
    const speed = Math.max(0, Math.min(1, (t - ms) / (t * 0.7)));
    bonus = Math.round(Math.max(1, next.rating - p.rating) * speed / 3);
    next.rating += bonus;
  }
  next.rating = Math.max(100, Math.min(3200, next.rating));
  return { next, delta: Math.round(next.rating) - Math.round(p.rating), bonus };
}
