import { COURSES } from '../data/courses';
import { INITIAL_FEN, playUci, pliesFromSans, posFromFen, type Color, type Ply } from './chess/core';
import { get, put } from './db/local';
import type { CardRow } from './db/types';
import { newSrs, review } from './srs';

/** Une ligne d'ouverture à jouer de mémoire. */
export interface Line { id: string; course: string; name: string; why?: string; me: Color; plies: Ply[]; card?: CardRow }

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const lineId = (course: string, name: string): string => `ouv-${course}-${slug(name)}`;

export function pliesFromUcis(ucis: string[], fen = INITIAL_FEN): Ply[] {
  let pos = posFromFen(fen);
  const out: Ply[] = [];
  for (const u of ucis) {
    const r = playUci(pos, u);
    if (!r) break;
    out.push(r.ply);
    pos = r.pos;
  }
  return out;
}

export function courseLines(id: string, cards: CardRow[]): Line[] {
  const c = COURSES.find((x) => x.id === id);
  const by = new Map(cards.map((x) => [x.id, x]));
  if (c) return c.lines.map((l) => { const lid = lineId(id, l.name); return { id: lid, course: id, name: l.name, why: l.why, me: c.me, plies: pliesFromSans(l.moves.split(' ')), card: by.get(lid) }; });
  return cards.filter((x) => x.kind === 'ouverture' && x.info.course === id).map(fromCard);
}
export const fromCard = (c: CardRow): Line => {
  const course = COURSES.find((x) => x.id === c.info.course);
  const src = course?.lines.find((l) => lineId(course.id, l.name) === c.id);
  return { id: c.id, course: c.info.course ?? '', name: c.info.line ?? 'Ligne', why: src?.why ?? c.info.text, me: c.info.me ?? course?.me ?? 'white', plies: pliesFromUcis(c.solution, c.fen), card: c };
};

export async function saveLine(l: Omit<Line, 'card'>, outcome?: 'ok' | 'lent' | 'rate'): Promise<void> {
  const old = await get('cards', l.id);
  const srs = old?.srs ?? newSrs();
  await put('cards', {
    id: l.id, kind: 'ouverture', fen: INITIAL_FEN, solution: l.plies.map((p) => p.uci),
    info: { course: l.course, line: l.name, me: l.me, text: l.why }, srs: outcome ? review(srs, outcome) : srs,
  });
}
