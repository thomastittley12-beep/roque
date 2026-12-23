import { castlingSide } from 'chessops/chess';
import { attacks } from 'chessops/attacks';
import { SquareSet } from 'chessops/squareSet';
import { makeSquare, squareFile, squareRank } from 'chessops/util';
import { makeSan } from 'chessops/san';
import { Chess, after, legalMove, other, posFromFen, playUci, sanOf, type Color, type NormalMove, type Role, type Square } from './core';
import {
  VALUE, attackersOf, balance, counts, discoveries, exchange, fileOpen, forkTargets, hangingPieces,
  isPassed, lines, mateInOne, matePattern, phaseOf, rawCapture, trappedPiece, withTurn,
} from './tactics';
import { Teller, agree, cap, join, num, showSan, tradeWords, un } from './french';
import { expected, isMate, mateIn, pct, type Score } from '../review/score';
import type { Cls } from '../review/classes';

export type IdeaKey =
  | 'mat' | 'mat-force' | 'promotion' | 'gain' | 'fourchette' | 'decouverte' | 'enfilade' | 'clouage' | 'piege'
  | 'menace-mat' | 'sauve' | 'defend' | 'echange' | 'reprise' | 'roque' | 'attaque' | 'developpe' | 'centre'
  | 'pion-passe' | 'colonne' | 'septieme' | 'roi-actif' | 'echec' | 'activite' | 'air';

export interface Idea {
  key: IdeaKey;
  weight: number;
  /** Groupe verbal, sans le sujet : « développes ton cavalier ». */
  say: (t: Teller) => string;
  squares: Square[];
}

const HOME: Record<Color, Record<'knight' | 'bishop', string[]>> = {
  white: { knight: ['b1', 'g1'], bishop: ['c1', 'f1'] },
  black: { knight: ['b8', 'g8'], bishop: ['c8', 'f8'] },
};
const CENTER = SquareSet.fromSquare(27).with(28).with(35).with(36);
const relRank = (sq: Square, c: Color): number => (c === 'white' ? squareRank(sq) : 7 - squareRank(sq));
const centerDist = (sq: Square): number => Math.max(Math.abs(squareFile(sq) - 3.5), Math.abs(squareRank(sq) - 3.5));

/** Ce qu'un coup accomplit, du plus important au plus anodin. Tout est vérifié sur l'échiquier. */
export function ideas(before: Chess, move: NormalMove, opts: { scoreAfter?: Score; recapture?: boolean } = {}): Idea[] {
  const us = before.turn;
  const them = other(us);
  const piece = before.board.get(move.from)!;
  const target = before.board.get(move.to);
  const next = after(before, move);
  const side = castlingSide(before, move);
  const to = side ? squareRank(move.from) * 8 + (side === 'h' ? 6 : 2) : move.to;
  const out: Idea[] = [];
  const add = (key: IdeaKey, weight: number, say: Idea['say'], squares: Square[] = []) => out.push({ key, weight, say, squares });
  const captured: Role | undefined = side ? undefined : target?.role ?? (piece.role === 'pawn' && squareFile(move.from) !== squareFile(move.to) ? 'pawn' : undefined);

  if (next.isCheckmate()) {
    const p = matePattern(next);
    const extra = p === 'couloir' ? " : c'est le mat du couloir" : p === 'etouffe' ? " : c'est le mat à l'étouffée" : '';
    add('mat', 100, (t) => `${t.verb('donnes', 'donne')} échec et mat${extra}`, [to]);
    return out;
  }
  const s = opts.scoreAfter;
  if (s !== undefined && isMate(s) && (us === 'white' ? s > 0 : s < 0) && mateIn(s) > 0) {
    const n = mateIn(s);
    add('mat-force', 95, (t) => `${t.verb('forces', 'force')} le mat en ${num(n)} coup${n > 1 ? 's' : ''}`, [to]);
  }

  if (move.promotion) {
    add('promotion', 70, (t) => `${t.verb('transformes', 'transforme')} ${t.own('pawn')} en ${un(move.promotion!).split(' ')[1]}`, [to]);
  }

  if (captured) {
    const gain = exchange(before, move);
    const free = rawCapture(next, to) === undefined;
    if (opts.recapture) {
      add('reprise', gain > 0 && free ? 42 : 40, (t) => `${t.verb('reprends', 'reprend')} en ${makeSquare(to)}`, [to]);
    } else if (gain >= 1 && !move.promotion) {
      if (free && captured !== 'pawn') {
        add('gain', 60 + VALUE[captured], (t) => `${t.verb('prends', 'prend')} ${t.foe(captured, to, agree(captured, 'non défendu'))}`, [to]);
      } else if (free) {
        add('gain', 36, (t) => `${t.verb('gagnes', 'gagne')} un pion en ${makeSquare(to)}`, [to]);
      } else if (gain >= 2) {
        add('gain', 58 + gain, (t) => `${t.verb('prends', 'prend')} ${t.foe(captured, to)} avec ${t.own(piece.role)}, qui vaut moins ${agree(captured, 'que lui', "qu'elle")}`, [to]);
      } else {
        add('gain', 34, (t) => `${t.verb('gagnes', 'gagne')} un pion dans l'échange`, [to]);
      }
    } else if (gain >= 0) {
      const ahead = balance(before.board, us) >= 2;
      const same = captured === piece.role;
      add('echange', ahead ? 35 : 22, (t) => {
        const base = same
          ? `${t.verb('échanges', 'échange')} les ${captured === 'pawn' ? 'pions' : captured === 'queen' ? 'dames' : captured === 'rook' ? 'tours' : captured === 'bishop' ? 'fous' : 'cavaliers'}`
          : `${t.verb('échanges', 'échange')} ${t.own(piece.role)} contre ${t.foe(captured)}`;
        return ahead && captured !== 'pawn' ? `${base} : avec plus de matériel, simplifier est une bonne idée` : base;
      }, [to]);
    }
  }

  const fork = side ? [] : forkTargets(next, to);
  if (fork.length >= 2) {
    const worth = fork.reduce((n, f) => n + Math.min(10, VALUE[f.role]), 0);
    add('fourchette', worth >= 8 ? 76 : 55, (t) =>
      `${t.verb('fais', 'fait')} une fourchette : ${t.own(before.board.get(move.from)!.role)} attaque à la fois ${join(fork.slice(0, 3).map((f) => t.foe(f.role)))}`,
      [to, ...fork.map((f) => f.sq)]);
  }

  const disc = side ? [] : discoveries(before, move, next);
  if (disc.length) {
    const d = disc[0];
    const slider = next.board.getRole(d.slider)!;
    if (d.target.role === 'king') {
      add('decouverte', 64, (t) => `${t.verb('donnes', 'donne')} un échec à la découverte avec ${t.own(slider, d.slider)}`, [d.slider, d.target.sq]);
    } else {
      add('decouverte', 62, (t) => `${t.verb('découvres', 'découvre')} une attaque : ${t.own(slider, d.slider)} vise ${t.foe(d.target.role, d.target.sq)}`, [d.slider, d.target.sq]);
    }
  }

  const old = new Set(lines(before, us).map((l) => `${l.slider}-${l.front.sq}-${l.back.sq}`));
  for (const l of lines(next, us)) {
    if (old.has(`${l.slider}-${l.front.sq}-${l.back.sq}`)) continue;
    const refute = rawCapture(next, l.slider);
    if (refute !== undefined && refute >= 0) continue;
    const slider = next.board.getRole(l.slider)!;
    if (l.kind === 'enfilade') {
      add('enfilade', 61, (t) => `${t.verb('fais', 'fait')} une enfilade : ${t.own(slider)} attaque ${t.foe(l.front.role)} et, derrière, ${t.foe(l.back.role)}`, [l.slider, l.front.sq, l.back.sq]);
    } else {
      add('clouage', l.back.role === 'king' ? 46 : 43, (t) =>
        `${t.verb('cloues', 'cloue')} ${t.foe(l.front.role, l.front.sq)} ${l.back.role === 'king' ? 'sur' : 'devant'} ${t.foe(l.back.role)}`, [l.slider, l.front.sq, l.back.sq]);
    }
    break;
  }

  const trapped = trappedPiece(next);
  if (trapped && trapped.sq !== to) {
    add('piege', 66, (t) => `${t.verb('pièges', 'piège')} ${t.foe(trapped.role, trapped.sq)} : ${agree(trapped.role, 'il', 'elle')} n'a plus de case sûre`, [trapped.sq]);
  }

  if (!next.isCheck()) {
    const m = mateInOne(withTurn(next, us));
    if (m) {
      const san = makeSan(withTurn(next, us), m);
      add('menace-mat', 56, (t) => `${t.verb('menaces', 'menace')} ${showSan(san)}`, [m.from, m.to]);
    }
  }

  const hb = hangingPieces(before, us);
  const ha = hangingPieces(next, us);
  const stillHangs = (sq: Square) => ha.some((h) => h.sq === sq);
  const movedHung = hb.find((h) => h.sq === move.from);
  if (movedHung && movedHung.role !== 'pawn' && !stillHangs(to) && !captured && !next.isCheck()) {
    add('sauve', 44 + Math.min(6, movedHung.gain), (t) => `${t.verb('mets', 'met')} ${t.own(movedHung.role)} à l'abri`, [to]);
  }
  const saved = next.isCheck() ? undefined : hb.find((h) => h.sq !== move.from && !stillHangs(h.sq) && next.board.get(h.sq)?.color === us);
  if (saved) {
    add('defend', (saved.role === 'pawn' ? 25 : 42) + Math.min(6, saved.gain), (t) => `${t.verb('protèges', 'protège')} ${t.own(saved.role, saved.sq)}`, [saved.sq]);
  }

  if (side) add('roque', 50, (t) => `${t.verb('mets', 'met')} ${t.own('king')} à l'abri en roquant et ${t.verb('actives', 'active')} une tour`, [to]);

  const threatsBefore = new Set(hangingPieces(withTurn(before, us), them).map((h) => h.sq));
  const threat = hangingPieces(withTurn(next, us), them).find((h) => !threatsBefore.has(h.sq));
  if (threat && !fork.some((f) => f.sq === threat.sq) && trapped?.sq !== threat.sq) {
    const byPawn = piece.role === 'pawn' && attacks({ role: 'pawn', color: us }, to, next.board.occupied).has(threat.sq);
    if (threat.role === 'pawn') {
      add('attaque', 18, (t) => `${t.verb('mets', 'met')} la pression sur ${t.foe('pawn', threat.sq)}`, [threat.sq]);
    } else {
      add('attaque', 36 + Math.min(6, VALUE[threat.role] / 2), (t) => `${t.verb('attaques', 'attaque')} ${t.foe(threat.role, threat.sq)}${byPawn ? ' avec un simple pion' : ''}`, [threat.sq]);
    }
  }

  const early = before.fullmoves <= 14;
  const developing = before.fullmoves <= 24;
  if ((piece.role === 'knight' || piece.role === 'bishop') && developing && HOME[us][piece.role].includes(makeSquare(move.from))) {
    const mid = attacks({ role: piece.role, color: us }, to, next.board.occupied).intersect(CENTER).nonEmpty();
    add('developpe', 30, (t) => `${t.verb('développes', 'développe')} ${t.own(piece.role)}${mid ? ' en visant le centre' : ''}`, [to]);
  }
  if (piece.role === 'pawn' && early && CENTER.has(to) && !captured) {
    const f = squareFile(move.from);
    const frees = relRank(move.from, us) === 1 && (f === 3 || f === 4);
    add('centre', 28, (t) => `${t.verb('occupes', 'occupe')} le centre${frees ? ` et ${t.verb('libères', 'libère')} un fou` : ''}`, [to]);
  }
  if (piece.role === 'pawn' && early && !captured && !CENTER.has(to)) {
    const reach = attacks({ role: 'pawn', color: us }, to, next.board.occupied).intersect(CENTER).intersect(next.board.pawn);
    const foeSq = reach.intersect(next.board[them]).first();
    const ownSq = reach.intersect(next.board[us]).first();
    if (foeSq !== undefined) add('centre', 27, (t) => `${t.verb('contestes', 'conteste')} le centre en attaquant ${t.foe('pawn', foeSq)}`, [to, foeSq]);
    else if (ownSq !== undefined && ownSq !== saved?.sq) add('centre', 23, (t) => `${t.verb('soutiens', 'soutient')} ${t.own('pawn', ownSq)}`, [to, ownSq]);
  }
  if (piece.role === 'pawn' && !move.promotion && relRank(to, us) >= 4 && isPassed(next.board, to, us)) {
    const left = 7 - relRank(to, us);
    add('pion-passe', 26 + relRank(to, us) * 2, (t) => `${t.verb('avances', 'avance')} ${t.own('pawn')} passé : encore ${num(left)} case${left > 1 ? 's' : ''} avant la promotion`, [to]);
  }
  if (piece.role === 'rook') {
    const f = squareFile(to);
    if (relRank(to, us) === 6 && next.board.pieces(them, 'pawn').intersect(SquareSet.fromRank(squareRank(to))).nonEmpty()) {
      add('septieme', 27, (t) => `${t.verb('installes', 'installe')} ${t.own('rook')} dans le camp adverse, sur la rangée des pions`, [to]);
    } else if (f !== squareFile(move.from) && fileOpen(next.board, f) && !captured) {
      add('colonne', 26, (t) => `${t.verb('places', 'place')} ${t.own('rook')} sur une colonne ouverte`, [to]);
    }
  }
  if (piece.role === 'king' && !side && phaseOf(before) === 'finale' && before.board.queen.isEmpty() && centerDist(to) < centerDist(move.from)) {
    add('roi-actif', 24, (t) => `${t.verb('actives', 'active')} ${t.own('king')}, très utile en finale`, [to]);
  }
  if (next.isCheck() && !fork.some((f) => f.role === 'king') && disc[0]?.target.role !== 'king') {
    add('echec', 20, (t) => `${t.verb('donnes', 'donne')} échec`, [to]);
  }
  if (piece.role === 'pawn' && !captured && relRank(move.from, us) === 1) {
    const king = before.board.kingOf(us)!;
    const castled = relRank(king, us) === 0 && (squareFile(king) >= 6 || squareFile(king) <= 2);
    if (castled && Math.abs(squareFile(king) - squareFile(to)) <= 1 && [0, 7].includes(squareFile(to))) {
      add('air', 13, (t) => `${t.verb('donnes', 'donne')} une case de fuite à ${t.own('king')}`, [to]);
    }
  }
  if (piece.role !== 'pawn' && piece.role !== 'king' && !captured) {
    const a0 = attacks(piece, move.from, before.board.occupied).size();
    const a1 = attacks(piece, to, next.board.occupied).size();
    if (a1 - a0 >= 3) add('activite', 14, (t) => `${t.verb('donnes', 'donne')} plus d'espace à ${t.own(piece.role)}`, [to]);
  }
  return out.sort((a, b) => b.weight - a.weight);
}

const TACTICAL: IdeaKey[] = ['mat', 'mat-force', 'gain', 'fourchette', 'decouverte', 'enfilade', 'clouage', 'piege', 'menace-mat', 'promotion'];
export const isTactical = (k: IdeaKey): boolean => TACTICAL.includes(k);

/** Idées qui font mal quand c'est l'adversaire qui les a. */
const ACTIVE = new Set<IdeaKey>([...TACTICAL, 'attaque', 'centre', 'developpe', 'colonne', 'septieme', 'pion-passe', 'roque']);
/** Idées qui parlent toutes de la pièce jouée : une seule suffit. */
const SELF = new Set<IdeaKey>(['sauve', 'colonne', 'septieme', 'activite', 'developpe', 'roi-actif', 'pion-passe']);
const TAKES = new Set<IdeaKey>(['gain', 'echange', 'reprise']);

export interface Outcome {
  /** Matériel net gagné par le camp au trait. */
  net: number;
  won: Partial<Record<Role, number>>;
  lost: Partial<Record<Role, number>>;
  sans: string[];
  /** Camp qui obtient une promotion dans la variante. */
  promoted?: Color;
}

/** Bilan matériel d'une variante, mesuré au premier moment calme où il se stabilise. */
export function pvOutcome(pos: Chess, pv: string[], max = 10): Outcome {
  const us = pos.turn;
  const them = other(us);
  const u0 = counts(pos.board, us);
  const t0 = counts(pos.board, them);
  const base = balance(pos.board, us);
  let cur = pos;
  const sans: string[] = [];
  const quiet: { net: number; n: number; pos: Chess }[] = [{ net: 0, n: 0, pos }];
  const promos: { n: number; color: Color }[] = [];
  for (let i = 0; i < Math.min(max, pv.length); i++) {
    const r = playUci(cur, pv[i]);
    if (!r) break;
    if (r.ply.uci.length > 4) promos.push({ n: i + 1, color: cur.turn });
    cur = r.pos;
    sans.push(r.ply.san);
    const nextUci = pv[i + 1];
    const m = nextUci ? legalMove(cur, nextUci) : undefined;
    const noisy = cur.isCheck() || (m && (cur.board.get(m.to)?.color === other(cur.turn) || m.promotion));
    const loose = !m && cur.board.occupied.nonEmpty() && hangingPieces(cur, other(cur.turn)).some((h) => h.gain >= 2);
    if (!noisy && !loose) quiet.push({ net: balance(cur.board, us) - base, n: i + 1, pos: cur });
  }
  const last = quiet[quiet.length - 1];
  const first = quiet.find((q, i) => q.net === last.net && quiet.slice(i).every((x) => x.net === last.net)) ?? last;
  const u1 = counts(first.pos.board, us);
  const t1 = counts(first.pos.board, them);
  const won: Outcome['won'] = {};
  const lost: Outcome['lost'] = {};
  for (const r of ['pawn', 'knight', 'bishop', 'rook', 'queen'] as Role[]) {
    const w = t0[r] - t1[r];
    const l = u0[r] - u1[r];
    const d = w - l;
    if (d > 0) won[r] = d;
    if (d < 0) lost[r] = -d;
  }
  // Un fou contre un cavalier : échange équilibré.
  const swap = (a: Outcome['won'], b: Outcome['won'], x: Role, y: Role) => {
    const n = Math.min(a[x] ?? 0, b[y] ?? 0);
    if (n) { a[x]! -= n; b[y]! -= n; }
  };
  swap(won, lost, 'knight', 'bishop');
  swap(won, lost, 'bishop', 'knight');
  return { net: first.net, won, lost, sans: sans.slice(0, first.n), promoted: promos.find((p) => p.n <= first.n)?.color };
}

/** « gagne une tour contre un fou », du point de vue du camp qui en profite. */
function profit(out: Outcome, us: Color, verb: [string, string]): string {
  if (out.promoted === us) return `${verb[1]} une nouvelle dame`;
  const w = tradeWords(out.lost, out.won);
  return w.won ? `${verb[0]} ${w.won}${w.lost ? ` contre ${w.lost}` : ''}` : '';
}

export type Tag =
  | 'mat-rate' | 'mat-subi' | 'piece-en-prise' | 'fourchette' | 'clouage' | 'decouverte' | 'enfilade' | 'piege'
  | 'tactique' | 'occasion' | 'ouverture' | 'roi' | 'positionnel';

export interface Reason { text: string; tag: Tag; squares: Square[] }

export interface MoveContext {
  fen: string;
  uci: string;
  cls: Cls;
  /** Le coup est joué par l'utilisateur. */
  mine: boolean;
  /** Meilleure variante avant le coup. */
  bestPv: string[];
  /** Meilleure variante après le coup (commence par la réponse adverse). */
  replyPv: string[];
  before: Score;
  after: Score;
  second?: Score;
  recapture?: boolean;
  opening?: string;
  /** La même pièce avait déjà bougé juste avant, dans l'ouverture. */
  twice?: boolean;
}

export interface Explanation {
  text: string;
  tags: Tag[];
  /** Cases à mettre en valeur. */
  squares: string[];
}

const line = (sans: string[], n = 4): string => sans.slice(0, n).map((s) => showSan(s)).join(' ');

/** Pourquoi un coup est mauvais, vu à travers la meilleure réponse adverse. */
function whyBad(before: Chess, move: NormalMove, next: Chess, c: MoveContext): Reason | undefined {
  const us = before.turn;
  const mover = new Teller({ mine: c.mine, p: c.mine ? 2 : 3 });
  const reply = new Teller({ mine: !c.mine, p: c.mine ? 3 : 2 });
  const which = new Teller({ mine: !c.mine, p: 3 });
  const Mover = c.mine ? 'Tu' : 'Ton adversaire';
  const can = c.mine ? 'ton adversaire peut' : 'tu peux';
  const r = c.replyPv[0] ? legalMove(next, c.replyPv[0]) : undefined;
  if (!r) return undefined;
  const rSan = showSan(makeSan(next, r));

  const losing = us === 'white' ? c.after < 0 : c.after > 0;
  if (isMate(c.after) && losing) {
    const n = mateIn(c.after);
    const same = isMate(c.before) && (us === 'white' ? c.before < 0 : c.before > 0);
    if (!same) {
      return {
        text: n <= 1
          ? `Ça permet ${rSan} : échec et mat.`
          : `${cap(can)} maintenant forcer le mat en ${num(n)} coups, en commençant par ${rSan}.`,
        tag: 'mat-subi', squares: [r.from, r.to],
      };
    }
  }

  const out = pvOutcome(next, c.replyPv);
  const taken = next.board.get(r.to);
  const isCapture = taken && taken.color === us;
  const gain = isCapture ? exchange(next, r) : 0;
  if (isCapture && gain >= 1 && out.net >= 1) {
    const free = rawCapture(after(next, r), r.to) === undefined;
    const by = next.board.getRole(r.from)!;
    const role = taken.role;
    const wasHanging = hangingPieces(before, us).some((h) => h.sq === r.to && h.gain >= 1);
    const place = [r.from, r.to];
    const tag: Tag = role === 'pawn' ? 'tactique' : 'piece-en-prise';
    if (r.to === move.to) {
      return {
        text: free
          ? `${Mover} ${mover.verb('mets', 'met')} ${mover.own(role)} sur une case où ${can} ${agree(role, 'le', 'la')} prendre gratuitement (${rSan}).`
          : `${cap(mover.own(role, r.to))} peut être ${agree(role, 'pris', 'prise')} par ${un(by)} (${rSan})${VALUE[by] < VALUE[role] ? ', qui vaut moins' : ''}.`,
        tag, squares: place,
      };
    }
    if (wasHanging) {
      return { text: `${cap(mover.own(role, r.to))} était ${agree(role, 'attaqué', 'attaquée')} et reste en prise : ${rSan}.`, tag, squares: place };
    }
    const guarded = attackersOf(before.board, r.to, us).has(move.from);
    const still = attackersOf(next.board, r.to, us).has(move.to);
    if (guarded && !still) {
      return { text: `En bougeant ${mover.own(before.board.getRole(move.from)!)}, ${c.mine ? 'tu ne défends' : 'ton adversaire ne défend'} plus ${mover.own(role, r.to)} : ${rSan}.`, tag, squares: place };
    }
    const opened = !attackersOf(before.board, r.to, other(us)).has(r.from) && attackersOf(next.board, r.to, other(us)).has(r.from);
    if (opened) {
      return { text: `Ce coup ouvre la ligne vers ${mover.own(role, r.to)} : ${rSan}.`, tag, squares: place };
    }
    return { text: `Ça laisse ${mover.own(role, r.to)} en prise : ${rSan}.`, tag, squares: place };
  }

  const ri = ideas(next, r, { recapture: false });
  const trick = ri.find((i) => ['fourchette', 'decouverte', 'enfilade', 'piege', 'clouage'].includes(i.key));
  if (trick && out.net >= 1.5) {
    const tag = (trick.key === 'piege' ? 'piege' : trick.key) as Tag;
    return {
      text: c.mine
        ? `Ton adversaire a ${rSan}, qui ${trick.say(which)}.`
        : `Tu as ${rSan}, qui ${trick.say(which)}.`,
      tag, squares: [r.from, ...trick.squares],
    };
  }
  if (out.net >= 1) {
    const what = profit(out, next.turn, c.mine ? ['gagne', 'obtient'] : ['gagnes', 'obtiens']);
    if (what) {
      return { text: `Après ${line(out.sans)}, ${c.mine ? 'ton adversaire' : 'tu'} ${what}.`, tag: 'tactique', squares: [r.from, r.to] };
    }
  }
  const mt = ri.find((i) => i.key === 'menace-mat');
  if (mt) return { text: `${c.mine ? 'Ton adversaire répond' : 'Tu peux répondre'} ${rSan} et ${mt.say(reply)}.`, tag: 'roi', squares: mt.squares };
  return undefined;
}

/** Défauts de principe, seulement quand ils se voient vraiment sur l'échiquier. */
function principle(before: Chess, move: NormalMove, next: Chess, c: MoveContext): Reason | undefined {
  const us = before.turn;
  const t = new Teller({ mine: c.mine, p: c.mine ? 2 : 3 });
  const S = c.mine ? 'Tu' : 'Ton adversaire';
  const role = before.board.getRole(move.from)!;
  const king = before.board.kingOf(us)!;
  const waiting = (['knight', 'bishop'] as const).reduce((n, r) =>
    n + HOME[us][r].filter((h) => { const p = next.board.get(sqOf(h)); return p?.role === r && p.color === us; }).length, 0);
  if ((role === 'king' || role === 'rook') && before.castles.castlingRights.intersect(SquareSet.fromRank(us === 'white' ? 0 : 7)).nonEmpty()
    && next.castles.castlingRights.intersect(SquareSet.fromRank(us === 'white' ? 0 : 7)).isEmpty() && !castlingSide(before, move) && before.board.queen.moreThanOne()) {
    return { text: `${S} ${t.verb('perds', 'perd')} le droit de roquer.`, tag: 'roi', squares: [king] };
  }
  const castled = relRank(king, us) === 0 && (squareFile(king) >= 6 || squareFile(king) <= 2);
  if (role === 'pawn' && castled && relRank(move.from, us) === 1 && Math.abs(squareFile(move.from) - squareFile(king)) <= 1 && before.board.queen.moreThanOne()) {
    return { text: `Ça affaiblit les pions devant ${t.own('king')}.`, tag: 'roi', squares: [king, move.to] };
  }
  if (before.fullmoves <= 9 && role === 'queen' && waiting >= 3) {
    return { text: `${S} ${t.verb('sors', 'sort')} ${t.own('queen')} trop tôt : ${num(waiting)} pièces attendent encore sur leur case de départ.`, tag: 'ouverture', squares: [move.to] };
  }
  if (before.fullmoves <= 12 && c.twice && waiting >= 2) {
    return { text: `${S} ${t.verb('rejoues', 'rejoue')} la même pièce alors que ${num(waiting)} autres attendent encore sur leur case de départ.`, tag: 'ouverture', squares: [move.to] };
  }
  if (role === 'knight' && before.fullmoves <= 15 && [0, 7].includes(squareFile(move.to))) {
    return { text: `Au bord de l'échiquier, ${t.own('knight')} contrôle peu de cases.`, tag: 'positionnel', squares: [move.to] };
  }
  return undefined;
}
const sqOf = (name: string): Square => (name.charCodeAt(1) - 49) * 8 + (name.charCodeAt(0) - 97);

const pick = <T,>(items: T[], seed: string): T => {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return items[h % items.length];
};

/** Phrase qui décrit un bon coup. */
function praise(list: Idea[], mine: boolean): string {
  const t = new Teller({ mine, p: mine ? 2 : 3 });
  const S = mine ? 'Tu' : 'Ton adversaire';
  if (!list.length) return '';
  const a = list[0];
  if (a.key === 'mat' || a.say(t).includes(':')) return `${S} ${a.say(t)}.`;
  const b = list.slice(1).find((i) => i.weight >= 20 && !i.say(t).includes(':') && !(SELF.has(a.key) && SELF.has(i.key)) && !(TAKES.has(a.key) && TAKES.has(i.key)));
  if (!b) return `${S} ${a.say(t)}.`;
  // La prise se raconte avant ce qu'elle permet.
  const [x, y] = TAKES.has(b.key) ? [b, a] : [a, b];
  return `${S} ${x.say(t)} et ${y.say(t)}.`;
}

/** « Mieux : ♗e3, qui protège ton cavalier. » */
export function betterMove(before: Chess, bestPv: string[], mine: boolean, scoreAfterBest?: Score): string {
  const m = bestPv[0] ? legalMove(before, bestPv[0]) : undefined;
  if (!m) return '';
  const san = showSan(makeSan(before, m));
  const list = ideas(before, m, { scoreAfter: scoreAfterBest });
  const t = new Teller({ mine, p: 3 });
  const top = list.find((i) => i.weight >= 14);
  if (!top) {
    const out = pvOutcome(before, bestPv);
    const what = out.net >= 1 ? profit(out, before.turn, ['gagne', 'obtient']) : '';
    return what ? `Mieux : ${san}, qui ${what}.` : `Mieux : ${san}.`;
  }
  const out = pvOutcome(before, bestPv);
  if (out.net >= 2 && !isTactical(top.key)) {
    const what = profit(out, before.turn, ['gagne', 'obtient']);
    if (what) return `Mieux : ${san}, qui ${what}.`;
  }
  return `Mieux : ${san}, qui ${top.say(t)}.`;
}

/** « ♗xc6, qui prend ton cavalier en c6. » : un coup et son idée principale, en une phrase. */
export function inShort(fen: string, uci: string, mine: boolean, o: { scoreAfter?: Score; recapture?: boolean } = {}): string {
  const pos = posFromFen(fen);
  const m = legalMove(pos, uci);
  if (!m) return '';
  const san = showSan(makeSan(pos, m));
  const top = ideas(pos, m, o).find((i) => i.weight >= 14);
  return top ? `${san}, qui ${top.say(new Teller({ mine, p: 3 }))}.` : `${san}.`;
}

/** La même explication sans la réponse, pour laisser chercher. */
export function withoutAnswer(text: string, fen: string, best: string | undefined, instead: string): string {
  const cut = text.replace(/\s?Mieux\s:.*$/, '').trim();
  const san = best ? showSan(sanOf(fen, best)) : '';
  return !cut || (san && cut.includes(san)) ? instead : cut;
}

export function explainMove(c: MoveContext): Explanation {
  const before = posFromFen(c.fen);
  const move = legalMove(before, c.uci);
  if (!move) return { text: '', tags: [], squares: [] };
  const us = before.turn;
  const next = after(before, move);
  const S = c.mine ? 'Tu' : 'Ton adversaire';
  const names = (sqs: Square[]) => [...new Set(sqs)].map(makeSquare);
  const ep0 = expected(c.before, us);
  const ep1 = expected(c.after, us);
  const list = ideas(before, move, { scoreAfter: c.after, recapture: c.recapture });

  if (c.cls === 'theorie') {
    const p = praise(list.filter((i) => i.weight >= 26).slice(0, 1), c.mine);
    return { text: `${c.opening ? `${c.opening}. ` : 'Coup de théorie. '}${p}`.trim(), tags: [], squares: [] };
  }
  if (c.cls === 'force') return { text: `C'était le seul coup légal.`, tags: [], squares: [] };

  const bad = c.cls === 'gaffe' || c.cls === 'erreur' || c.cls === 'imprecision' || c.cls === 'manque';
  if (bad) {
    const tags: Tag[] = [];
    let text = '';
    let squares: Square[] = [];
    const best = c.bestPv[0] ? legalMove(before, c.bestPv[0]) : undefined;
    const bestSan = best ? showSan(makeSan(before, best)) : '';
    const hadMate = isMate(c.before) && (us === 'white' ? c.before > 0 : c.before < 0);
    const reason = whyBad(before, move, next, c);
    const bestOut = pvOutcome(before, c.bestPv);
    if (hadMate && !(isMate(c.after) && (us === 'white' ? c.after > 0 : c.after < 0))) {
      const n = mateIn(c.before);
      text = `${S} ${c.mine ? 'avais' : 'avait'} un mat en ${num(n)} avec ${bestSan}.`;
      tags.push('mat-rate');
      if (reason && c.cls === 'gaffe') text += ` ${reason.text}`;
      return { text, tags, squares: best ? names([best.from, best.to]) : [] };
    }
    if (c.cls === 'manque' && best) {
      const what = profit(bestOut, us, ['gagnait', 'donnait']);
      const bi = ideas(before, best)[0];
      const t = new Teller({ mine: c.mine, p: 3 });
      if (bestOut.net >= 1 && what) {
        text = `${c.mine ? "Ton adversaire venait de se tromper et tu ne l'as pas puni" : "Tu venais de te tromper et ton adversaire ne t'a pas puni"} : ${bestSan} ${what}.`;
      } else {
        text = `${c.mine ? 'Occasion ratée après une erreur adverse' : 'Ton adversaire laisse passer sa chance'} : ${bestSan} était bien plus fort${bi ? `, car ce coup ${bi.say(t)}` : ''}.`;
      }
      tags.push(bi?.key === 'fourchette' ? 'fourchette' : 'occasion');
      return { text, tags, squares: names([best.from, best.to]) };
    }
    const r = reason ?? (c.cls === 'imprecision' || c.cls === 'erreur' ? principle(before, move, next, c) : undefined);
    if (r) {
      text = r.text;
      tags.push(r.tag);
      squares = r.squares;
    } else if (bestOut.net >= 1.5 && best) {
      text = `${S} ${c.mine ? 'rates' : 'rate'} une occasion : ${bestSan} ${profit(bestOut, us, ['gagnait', 'donnait']) || 'gagnait du matériel'}.`;
      tags.push('occasion');
      return { text, tags, squares: names([best.from, best.to]) };
    } else {
      const from = c.mine ? 'Tes chances' : 'Ses chances';
      const rm = c.replyPv[0] ? legalMove(next, c.replyPv[0]) : undefined;
      const ri = rm ? ideas(next, rm)[0] : undefined;
      if (rm && ri && ACTIVE.has(ri.key)) {
        const rt = new Teller({ mine: !c.mine, p: 3 });
        text = `${c.mine ? 'Ton adversaire peut' : 'Tu peux'} répondre ${showSan(makeSan(next, rm))}, qui ${ri.say(rt)}.`;
        squares = [rm.from, rm.to];
      } else {
        text = `${from} passent de ${pct(ep0)} à ${pct(ep1)}.`;
      }
      tags.push(ri && isTactical(ri.key) ? 'tactique' : before.fullmoves <= 10 ? 'ouverture' : 'positionnel');
    }
    const better = betterMove(before, c.bestPv, c.mine, c.before);
    return { text: `${text} ${better}`.trim(), tags, squares: names(squares) };
  }

  const tags: Tag[] = [];
  const main = praise(list, c.mine);
  if (c.cls === 'brillant') {
    const lost = hangingPieces(next, us)[0];
    const t = new Teller({ mine: c.mine, p: c.mine ? 2 : 3 });
    let text = lost
      ? `${S} ${t.verb('sacrifies', 'sacrifie')} ${t.own(lost.role, lost.sq)}`
      : `${S} ${t.verb('sacrifies', 'sacrifie')} du matériel`;
    const top = list.find((i) => isTactical(i.key) && i.key !== 'gain') ?? list.find((i) => i.weight >= 30 && i.key !== 'echange');
    text += top ? `, mais ${c.mine ? 'tu' : 'il'} ${top.say(t)}.` : `, et la position tient : ${c.mine ? 'tes' : 'ses'} chances sont de ${pct(ep1)}.`;
    return { text, tags, squares: lost ? names([lost.sq]) : [] };
  }
  if (c.cls === 'superbe' && c.second !== undefined) {
    const e2 = expected(c.second, us);
    const who = c.mine ? 'tes' : 'ses';
    const only = `C'était le seul bon coup : le deuxième choix ramenait ${who} chances à ${pct(e2)}.`;
    return { text: main ? `${main} ${only}` : only, tags, squares: [] };
  }
  if (main && list[0].weight >= 14) {
    return { text: main, tags, squares: names(list[0].squares.slice(0, 3)) };
  }
  const dull = c.mine
    ? ['Un coup solide, qui garde ta position en ordre.', 'Rien à redire : ta position reste saine.', 'Un coup tranquille et utile.']
    : ['Un coup solide de ton adversaire.', 'Ton adversaire garde sa position en ordre.', 'Un coup tranquille de ton adversaire.'];
  return { text: pick(dull, c.uci + c.fen), tags, squares: [] };
}

/** Indice de premier niveau : dit quoi chercher, sans donner le coup. */
export function hintFor(fen: string, bestUci: string, scoreAfter?: Score): { text: string; squares: string[] } {
  const pos = posFromFen(fen);
  const m = legalMove(pos, bestUci);
  if (!m) return { text: 'Prends ton temps et regarde les échecs, les prises et les menaces.', squares: [] };
  const top = ideas(pos, m, { scoreAfter })[0];
  const role = pos.board.getRole(m.from)!;
  const t = new Teller({ mine: true, p: 2 });
  const piece = t.own(role, m.from);
  const from = [makeSquare(m.from)];
  const T: Partial<Record<IdeaKey, string>> = {
    mat: 'Il y a un mat en un coup. Regarde tous les échecs possibles.',
    'mat-force': 'Tu peux forcer le mat. Commence par les coups qui donnent échec.',
    promotion: 'Un de tes pions est tout près de la promotion.',
    gain: "Une pièce adverse n'est pas assez défendue. Laquelle peux-tu prendre ?",
    fourchette: `Cherche une fourchette : ${piece} peut attaquer deux cibles à la fois.`,
    decouverte: `${cap(piece)} cache une ligne d'attaque. Que se passe-t-il s'${agree(role, 'il', 'elle')} s'écarte ?`,
    enfilade: 'Deux pièces adverses sont alignées. Quelle pièce peut en profiter ?',
    clouage: 'Tu peux clouer une pièce adverse, pour l’empêcher de bouger.',
    piege: 'Une pièce adverse manque de cases. Peux-tu l’enfermer ?',
    'menace-mat': 'Vise le roi adverse : tu peux créer une menace de mat.',
    sauve: `${cap(piece)} est en danger. Trouve-lui une case sûre.`,
    defend: 'Une de tes pièces est attaquée et mal défendue. Protège-la.',
    echange: 'Un échange te serait favorable ici.',
    reprise: 'Ton adversaire vient de prendre. Avec quelle pièce reprendre ?',
    roque: 'Ton roi serait mieux à l’abri.',
    attaque: 'Tu peux gagner du temps en attaquant une pièce adverse.',
    developpe: `Une pièce dort encore sur sa case de départ : pense à ${piece}.`,
    centre: 'Prends de la place au centre avec un pion.',
    'pion-passe': 'Ton pion passé peut avancer.',
    colonne: 'Une de tes tours peut prendre une colonne ouverte.',
    septieme: 'Une de tes tours peut entrer dans le camp adverse.',
    'roi-actif': 'En finale, ton roi doit participer.',
  };
  const text = top ? T[top.key] : undefined;
  return { text: text ?? `Regarde ce que ${piece} peut faire de mieux.`, squares: from };
}

/** Menace adverse, si on lui laissait jouer deux fois de suite. */
export function describeThreat(fen: string, threatUci: string): { text: string; from: string; to: string } | undefined {
  const pos = posFromFen(fen);
  if (pos.isCheck()) return undefined;
  const flipped = withTurn(pos, other(pos.turn));
  const m = legalMove(flipped, threatUci);
  if (!m) return undefined;
  const top = ideas(flipped, m).find((i) => isTactical(i.key) || i.key === 'attaque');
  if (!top) return undefined;
  const t = new Teller({ mine: false, p: 3 });
  return { text: `Attention à ${showSan(makeSan(flipped, m))} : ton adversaire ${top.say(t)}.`, from: makeSquare(m.from), to: makeSquare(m.to) };
}
