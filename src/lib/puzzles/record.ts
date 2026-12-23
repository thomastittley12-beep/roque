import { useApp } from '../state';
import { all, put, putMany } from '../db/local';
import type { AttemptRow, PuzzleMode, RunMode } from '../db/types';
import { ratePuzzle } from './glicko';
import { userMoves, type Puzzle } from './puzzle';

let seenCache: Set<string> | undefined;
export async function seenPuzzles(): Promise<Set<string>> {
  seenCache ??= new Set((await all('attempts')).map((a) => a.puzzleId));
  return seenCache;
}

type Attempt = Omit<AttemptRow, 'updatedAt' | 'dirty'>;
const attempt = (p: Puzzle, mode: PuzzleMode, ok: boolean, ms: number, delta: number, ratingAfter: number, at = Date.now()): Attempt => ({
  id: crypto.randomUUID(), puzzleId: p.id, mode, ok, ms: Math.round(Math.min(ms, 3_600_000)), puzzleRating: p.rating, delta, ratingAfter, themes: p.themes, at,
});

/** Problème classé : met à jour le classement et l'historique. */
export async function recordRated(p: Puzzle, ok: boolean, ms: number): Promise<{ delta: number; bonus: number; rating: number }> {
  const { profile, update } = useApp.getState();
  const r = ratePuzzle(profile.puzzle, { rating: p.rating, moves: userMoves(p) }, ok, ms);
  const rating = Math.round(r.next.rating);
  await update({ puzzle: { ...r.next, peak: Math.max(profile.puzzle.peak, rating) } });
  await put('attempts', attempt(p, 'classe', ok, ms, r.delta, rating));
  (await seenPuzzles()).add(p.id);
  return { delta: r.delta, bonus: r.bonus, rating };
}

export async function recordPlain(p: Puzzle, mode: PuzzleMode, ok: boolean, ms: number): Promise<void> {
  await put('attempts', attempt(p, mode, ok, ms, 0, Math.round(useApp.getState().profile.puzzle.rating)));
  (await seenPuzzles()).add(p.id);
}

export interface Tried { puzzle: Puzzle; ok: boolean; ms: number }
export async function recordRun(mode: RunMode, score: number, tried: Tried[], detail: Record<string, unknown> = {}): Promise<{ best: number; record: boolean }> {
  const prev = (await all('runs')).filter((r) => r.mode === mode);
  const best = Math.max(0, ...prev.map((r) => r.score));
  const now = Date.now();
  await put('runs', { id: crypto.randomUUID(), mode, score, at: now, detail: { ...detail, rates: tried.filter((t) => !t.ok).map((t) => t.puzzle.id) } });
  const m: PuzzleMode = mode === 'battle' ? 'battle' : 'rush';
  const rating = Math.round(useApp.getState().profile.puzzle.rating);
  await putMany('attempts', tried.map((t, i) => attempt(t.puzzle, m, t.ok, t.ms, 0, rating, now - (tried.length - i))));
  tried.forEach((t) => seenCache?.add(t.puzzle.id));
  return { best: Math.max(best, score), record: score > best && score > 0 };
}
