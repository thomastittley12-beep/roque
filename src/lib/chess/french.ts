import type { Color, Role, Square } from 'chessops/types';
import { makeSquare } from 'chessops/util';

type Gender = 'm' | 'f';
const NAMES: Record<Role, { one: string; many: string; g: Gender }> = {
  pawn: { one: 'pion', many: 'pions', g: 'm' },
  knight: { one: 'cavalier', many: 'cavaliers', g: 'm' },
  bishop: { one: 'fou', many: 'fous', g: 'm' },
  rook: { one: 'tour', many: 'tours', g: 'f' },
  queen: { one: 'dame', many: 'dames', g: 'f' },
  king: { one: 'roi', many: 'rois', g: 'm' },
};

export const roleName = (r: Role): string => NAMES[r].one;
export const feminine = (r: Role): boolean => NAMES[r].g === 'f';
export const agree = (r: Role, masc: string, fem = masc + 'e'): string => (feminine(r) ? fem : masc);
export const le = (r: Role): string => `${feminine(r) ? 'la' : 'le'} ${NAMES[r].one}`;
export const un = (r: Role): string => `${feminine(r) ? 'une' : 'un'} ${NAMES[r].one}`;
export const du = (r: Role): string => (feminine(r) ? `de la ${NAMES[r].one}` : `du ${NAMES[r].one}`);
export const plural = (r: Role, n: number): string => (n > 1 ? `${n} ${NAMES[r].many}` : un(r));

const NUM = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
export const num = (n: number): string => NUM[n] ?? String(n);

export const colorName = (c: Color): string => (c === 'white' ? 'les Blancs' : 'les Noirs');
export const ColorName = (c: Color): string => (c === 'white' ? 'Blancs' : 'Noirs');

/** « a, b et c » */
export function join(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}

export const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

const FIGURINE: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
const LETTER: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
export type Notation = 'figurine' | 'francais' | 'anglais';

let notation: Notation = 'figurine';
export const setNotation = (n: Notation): void => { notation = n; };

/** Écrit un coup SAN dans la notation choisie par le joueur. */
export function showSan(san: string, n: Notation = notation): string {
  if (n === 'anglais') return san;
  const map = n === 'figurine' ? FIGURINE : LETTER;
  return san.replace(/[KQRBN]/g, (c) => (n === 'figurine' ? map[c] + '\uFE0E' : map[c]));
}

const SPOKEN: Record<string, string> = { K: 'roi', Q: 'dame', R: 'tour', B: 'fou', N: 'cavalier' };

/** Lecture d'un coup à voix haute. */
export function speakSan(san: string): string {
  if (san.startsWith('O-O-O')) return 'grand roque';
  if (san.startsWith('O-O')) return 'petit roque';
  const m = san.match(/^([KQRBN])?([a-h]?[1-8]?)(x)?([a-h][1-8])(?:=([QRBN]))?([+#])?$/);
  if (!m) return san;
  const [, piece, , takes, to, promo, check] = m;
  let s = `${piece ? SPOKEN[piece] : 'pion'} ${takes ? 'prend ' : ''}${to}`;
  if (promo) s += `, promotion ${SPOKEN[promo]}`;
  if (check === '#') s += ', échec et mat';
  else if (check) s += ', échec';
  return s;
}

/**
 * Point de vue d'un texte. `mine` : le coup est joué par l'utilisateur.
 * `p` : personne du verbe (tu / il).
 */
export interface Voice { mine: boolean; p: 2 | 3 }

export class Teller {
  constructor(readonly v: Voice) {}
  verb(second: string, third: string): string { return this.v.p === 2 ? second : third; }
  /** Pièce du camp qui joue. */
  own(r: Role, sq?: Square): string {
    const poss = this.v.mine ? (feminine(r) ? 'ta' : 'ton') : (feminine(r) ? 'sa' : 'son');
    return `${poss} ${NAMES[r].one}${sq === undefined ? '' : ` en ${makeSquare(sq)}`}`;
  }
  /** Pièce du camp d'en face, avec un adjectif au besoin. */
  foe(r: Role, sq?: Square, adj = ''): string {
    const at = `${adj ? ` ${adj}` : ''}${sq === undefined ? '' : ` en ${makeSquare(sq)}`}`;
    if (this.v.mine) return at ? `${le(r)}${at}` : `${le(r)} adverse`;
    return `${feminine(r) ? 'ta' : 'ton'} ${NAMES[r].one}${at}`;
  }
}

/** Bilan matériel en mots : ce qui est perdu d'un côté et repris de l'autre. */
export function tradeWords(lost: Partial<Record<Role, number>>, won: Partial<Record<Role, number>>): { lost: string; won: string } {
  const order: Role[] = ['queen', 'rook', 'bishop', 'knight', 'pawn'];
  const words = (c: Partial<Record<Role, number>>) =>
    join(order.filter((r) => (c[r] ?? 0) > 0).map((r) => plural(r, c[r]!)));
  return { lost: words(lost), won: words(won) };
}
