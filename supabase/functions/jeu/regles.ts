/**
 * Règles d'une partie entre amis : tout ce qui décide, sans réseau ni base de données.
 * Le même fichier sert à l'arbitre (serveur), à l'app et aux tests.
 */
import { Chess, normalizeMove } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseUci, squareRank } from 'chessops/util';

export type Camp = 'blanc' | 'noir';
export type Raison =
  | 'mat' | 'abandon' | 'temps' | 'pat' | 'materiel' | 'repetition' | '50coups' | 'accord' | 'temps-materiel'
  | 'refus' | 'annulation';

export interface Partie {
  id: string;
  blanc: string;
  noir: string;
  blanc_nom: string;
  noir_nom: string;
  /** Qui a lancé le défi. */
  par: string;
  hasard: boolean;
  statut: 'defi' | 'en-cours' | 'finie' | 'annulee';
  /** null : sans limite de temps. */
  base_ms: number | null;
  inc_ms: number;
  /** Coups UCI séparés par des espaces. */
  coups: string;
  /** Temps restant du joueur après chacun de ses coups. */
  pendules: number[];
  blanc_ms: number | null;
  noir_ms: number | null;
  trait_a: number | null;
  nulle_par: string | null;
  /** Demi-coup de la dernière offre de nulle de chaque camp. */
  nulle_blanc: number | null;
  nulle_noir: number | null;
  resultat: '1-0' | '0-1' | '1/2-1/2' | null;
  raison: Raison | null;
  revanche: string | null;
  v: number;
  cree_a: string;
  debut_a: number | null;
  fini_a: number | null;
}
type Suite = Partial<Partie>;

/** Geste refusé, avec un code que l'app sait expliquer. */
export class Refus extends Error {
  constructor(readonly code: string) { super(code); }
}

/** Temps rendu à chaque coup pour le trajet entre le téléphone et le serveur. */
const TRAJET = 300;
/** Marge avant de déclarer la chute, au cas où un coup serait en route. */
const MARGE = 500;
/** Demi-coups à attendre entre deux offres de nulle du même joueur. */
const ENTRE_NULLES = 6;

export const listeCoups = (p: Partie): string[] => (p.coups ? p.coups.split(' ') : []);
export const autre = (c: Camp): Camp => (c === 'blanc' ? 'noir' : 'blanc');
export const trait = (p: Partie): Camp => (listeCoups(p).length % 2 ? 'noir' : 'blanc');
export const campDe = (p: Partie, qui: string): Camp | undefined => (qui === p.blanc ? 'blanc' : qui === p.noir ? 'noir' : undefined);

/** Temps restant d'un camp à l'instant `t`. La pendule part après le premier coup de chacun. */
export function restant(p: Partie, camp: Camp, t: number): number | null {
  const ms = camp === 'blanc' ? p.blanc_ms : p.noir_ms;
  if (p.base_ms === null || ms === null) return null;
  const court = p.statut === 'en-cours' && trait(p) === camp && listeCoups(p).length >= 2 && p.trait_a !== null;
  return court ? ms - Math.max(0, t - p.trait_a!) : ms;
}

const cle = (pos: Chess): string => makeFen(pos.toSetup(), { epd: true });

function rejouer(coups: string[]): { pos: Chess; vues: string[] } {
  const pos = Chess.default();
  const vues = [cle(pos)];
  for (const u of coups) {
    pos.play(normalizeMove(pos, parseUci(u)!));
    vues.push(cle(pos));
  }
  return { pos, vues };
}

function joueur(p: Partie, qui: string): Camp {
  const c = campDe(p, qui);
  if (!c) throw new Refus('absent');
  return c;
}
function encours(p: Partie): void {
  if (p.statut !== 'en-cours') throw new Refus('finie');
}

const fin = (gagnant: Camp | undefined, raison: Raison, t: number): Suite => ({
  statut: 'finie', resultat: gagnant === 'blanc' ? '1-0' : gagnant === 'noir' ? '0-1' : '1/2-1/2', raison, fini_a: t, nulle_par: null,
});

/** Le camp au trait n'a plus de temps. Sans matériel pour mater en face, c'est nulle. */
function chute(p: Partie, camp: Camp, pos: Chess, t: number): Suite {
  const gagnant = autre(camp);
  const seul = pos.hasInsufficientMaterial(gagnant === 'blanc' ? 'white' : 'black');
  return { ...(seul ? fin(undefined, 'temps-materiel', t) : fin(gagnant, 'temps', t)), [camp === 'blanc' ? 'blanc_ms' : 'noir_ms']: 0 };
}

/** `n` : nombre de coups déjà joués vus par l'app. Un coup renvoyé après une coupure est reconnu. */
export function jouer(p: Partie, qui: string, n: number, uci: string, t: number): Suite {
  const camp = joueur(p, qui);
  const coups = listeCoups(p);
  if (n === coups.length - 1 && coups[n] === uci) return {};
  encours(p);
  if (n !== coups.length) throw new Refus('decale');
  if (trait(p) !== camp) throw new Refus('trait');
  const { pos, vues } = rejouer(coups);
  const lu = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) ? parseUci(uci) : undefined;
  if (!lu || !('from' in lu)) throw new Refus('illegal');
  const m = normalizeMove(pos, lu);
  const pion = pos.board.getRole(lu.from) === 'pawn' && [0, 7].includes(squareRank(lu.to));
  if (!pos.isLegal(m) || pion !== (lu.promotion !== undefined)) throw new Refus('illegal');

  const cote = camp === 'blanc' ? 'blanc_ms' : 'noir_ms';
  let ms = p.base_ms === null ? null : p[cote];
  if (ms !== null && coups.length >= 2) {
    ms -= Math.max(0, t - p.trait_a! - TRAJET);
    if (ms <= 0) return chute(p, camp, pos, t);
    ms += p.inc_ms;
  }
  pos.play(m);
  const vue = cle(pos);
  const suite: Suite = {
    coups: [...coups, uci].join(' '), trait_a: t,
    ...(ms === null ? {} : { [cote]: Math.round(ms), pendules: [...p.pendules, Math.round(ms)] }),
    // Jouer sans répondre à une offre de nulle, c'est la refuser.
    ...(p.nulle_par && p.nulle_par !== qui ? { nulle_par: null } : {}),
  };
  if (pos.isCheckmate()) return { ...suite, ...fin(camp, 'mat', t) };
  if (pos.isStalemate()) return { ...suite, ...fin(undefined, 'pat', t) };
  if (pos.isInsufficientMaterial()) return { ...suite, ...fin(undefined, 'materiel', t) };
  if (vues.filter((x) => x === vue).length >= 2) return { ...suite, ...fin(undefined, 'repetition', t) };
  if (pos.halfmoves >= 100) return { ...suite, ...fin(undefined, '50coups', t) };
  return suite;
}

export function accepter(p: Partie, qui: string, t: number): Suite {
  joueur(p, qui);
  if (p.statut === 'en-cours') return {};
  if (p.statut !== 'defi' || p.par === qui) throw new Refus('defi');
  return { statut: 'en-cours', debut_a: t, trait_a: t, blanc_ms: p.base_ms, noir_ms: p.base_ms };
}

/** Refuse ou retire un défi, ou annule une partie où l'un des deux n'a pas encore joué. */
export function annuler(p: Partie, qui: string, t: number): Suite {
  joueur(p, qui);
  if (p.statut === 'annulee') return {};
  if (p.statut === 'defi') return { statut: 'annulee', raison: p.par === qui ? 'annulation' : 'refus', fini_a: t };
  if (p.statut !== 'en-cours' || listeCoups(p).length >= 2) throw new Refus('trop-tard');
  return { statut: 'annulee', raison: 'annulation', fini_a: t };
}

export function abandonner(p: Partie, qui: string, t: number): Suite {
  const camp = joueur(p, qui);
  encours(p);
  return listeCoups(p).length < 2 ? annuler(p, qui, t) : fin(autre(camp), 'abandon', t);
}

/** Propose la nulle, ou accepte celle qu'on nous propose. */
export function nulle(p: Partie, qui: string, t: number): Suite {
  const camp = joueur(p, qui);
  encours(p);
  const n = listeCoups(p).length;
  if (p.nulle_par === qui) return {};
  if (p.nulle_par) return fin(undefined, 'accord', t);
  const avant = camp === 'blanc' ? p.nulle_blanc : p.nulle_noir;
  if (n < 2 || (avant !== null && n - avant < ENTRE_NULLES)) throw new Refus('nulle');
  return { nulle_par: qui, [camp === 'blanc' ? 'nulle_blanc' : 'nulle_noir']: n };
}
export function sansNulle(p: Partie, qui: string): Suite {
  joueur(p, qui);
  return p.nulle_par ? { nulle_par: null } : {};
}

/** Constate une chute au temps. Ne fait rien si la pendule n'est pas vraiment à zéro. */
export function temps(p: Partie, qui: string, t: number): Suite {
  joueur(p, qui);
  if (p.statut !== 'en-cours') return {};
  const camp = trait(p);
  const r = restant(p, camp, t);
  return r === null || r > -MARGE ? {} : chute(p, camp, rejouer(listeCoups(p)).pos, t);
}
