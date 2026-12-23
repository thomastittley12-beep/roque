import { attacks } from 'chessops/attacks';
import { after, legalMove, other, type Chess } from '../chess/core';
import { VALUE, exchange } from '../chess/tactics';
import type { Style } from '../engine/maiaCore';

export interface Bot {
  id: string;
  name: string;
  /** Niveau affiché, sur l'échelle de Maia (blitz Lichess). */
  elo: number;
  tagline: string;
  hue: number;
  style: Style;
  /** Joué par Stockfish à pleine force. */
  engine?: boolean;
}

type Bias = NonNullable<Style['bias']>;
const king = (pos: Chess) => pos.board.kingOf(other(pos.turn))!;
const dist = (a: number, b: number) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)));

/** Aime s'approcher du roi, donner échec et prendre. */
const attack: Bias = (pos, uci) => {
  const m = legalMove(pos, uci)!;
  const n = after(pos, m);
  return (n.isCheck() ? 0.7 : 0) + (dist(m.to, king(pos)) < dist(m.from, king(pos)) ? 0.35 : 0) + (dist(m.to, king(pos)) <= 2 ? 0.4 : 0);
};
/** Échange dès que possible. */
const trade: Bias = (pos, uci) => {
  const m = legalMove(pos, uci)!;
  return pos.board.get(m.to)?.color === other(pos.turn) && exchange(pos, m) >= 0 ? 0.9 : 0;
};
/** Préfère garder ses pièces protégées. */
const solid: Bias = (pos, uci) => {
  const m = legalMove(pos, uci)!;
  const n = after(pos, m);
  const mine = n.board.get(m.to);
  if (!mine) return 0;
  let guards = 0;
  for (const [sq, p] of n.board) if (p.color === mine.color && sq !== m.to && attacks(p, sq, n.board.occupied).has(m.to)) guards++;
  return Math.min(2, guards) * 0.25;
};
/** Pousse ses pions. */
const pawns: Bias = (pos, uci) => (pos.board.getRole(legalMove(pos, uci)!.from) === 'pawn' ? 0.6 : 0);
/** Sort sa dame tôt et la fait travailler. */
const queen: Bias = (pos, uci) => (pos.board.getRole(legalMove(pos, uci)!.from) === 'queen' ? 0.8 : 0);
/** Cherche les cavaliers. */
const knights: Bias = (pos, uci) => (pos.board.getRole(legalMove(pos, uci)!.from) === 'knight' ? 0.55 : 0);
/** Se jette sur tout ce qui est à prendre. */
const greedy: Bias = (pos, uci) => {
  const t = pos.board.get(legalMove(pos, uci)!.to);
  return t && t.color === other(pos.turn) ? 0.3 + VALUE[t.role] * 0.12 : 0;
};

export const BOTS: Bot[] = [
  { id: 'ti-poil', name: 'Ti-Poil', elo: 600, tagline: 'Apprend les règles. Laisse souvent traîner ses pièces.', hue: 32, style: { temperature: 1.6, topP: 0.995 } },
  { id: 'maude', name: 'Maude', elo: 700, tagline: 'Prend tout ce qui bouge, même quand il ne faudrait pas.', hue: 350, style: { temperature: 1.15, topP: 0.98, bias: greedy } },
  { id: 'gustave', name: 'Gustave', elo: 850, tagline: 'Sort sa dame au troisième coup et espère le mat du berger.', hue: 265, style: { temperature: 0.95, topP: 0.97, bias: queen } },
  { id: 'rosalie', name: 'Rosalie', elo: 1000, tagline: 'Avance ses pions comme une vague.', hue: 145, style: { temperature: 0.85, topP: 0.96, bias: pawns } },
  { id: 'emile', name: 'Émile', elo: 1150, tagline: 'Fidèle à ses cavaliers, champion des fourchettes.', hue: 205, style: { temperature: 0.8, topP: 0.95, bias: knights } },
  { id: 'oceane', name: 'Océane', elo: 1300, tagline: 'Attaque ton roi dès que tu as le dos tourné.', hue: 185, style: { temperature: 0.75, topP: 0.95, bias: attack } },
  { id: 'fernand', name: 'Fernand', elo: 1500, tagline: 'Échange tout et te bat en finale.', hue: 22, style: { temperature: 0.65, topP: 0.93, bias: trade } },
  { id: 'beatrice', name: 'Béatrice', elo: 1700, tagline: 'Solide comme un mur. Attend ton erreur.', hue: 300, style: { temperature: 0.6, topP: 0.92, bias: solid } },
  { id: 'victor', name: 'Victor', elo: 1950, tagline: 'Joue pour l’initiative et ne recule jamais.', hue: 8, style: { temperature: 0.5, topP: 0.9, bias: attack } },
  { id: 'simone', name: 'Simone', elo: 2300, tagline: 'Précise, patiente, et sans pitié.', hue: 230, style: { temperature: 0.35, topP: 0.85, bias: solid } },
  { id: 'stockfish', name: 'Stockfish', elo: 3200, tagline: 'Le moteur, à pleine force. Bonne chance.', hue: 90, style: { temperature: 0.1, topP: 0.1 }, engine: true },
];
export const botById = (id: string): Bot | undefined => BOTS.find((b) => b.id === id);

/** Équivalence approximative entre le blitz de Lichess (l'échelle de Maia) et le rapide de chess.com. */
export const toChesscom = (elo: number): number => (elo <= 1500 ? (elo - 600) * 1.05 + 250 : elo - 305);
export const fromChesscom = (cc: number): number => (cc <= 1195 ? (cc - 250) / 1.05 + 600 : cc + 305);
/** Les mêmes, arrondies pour l'affichage et bornées aux niveaux de Maia. */
export const chesscomEq = (elo: number): number => Math.round(Math.max(100, toChesscom(elo)) / 50) * 50;
export const eloFrom = (cc: number): number => Math.max(600, Math.min(2600, Math.round(fromChesscom(cc) / 50) * 50));
