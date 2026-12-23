import { campDe, listeCoups, type Partie, type Raison } from '../../../supabase/functions/jeu/regles';
import { INITIAL_FEN, buildPgn, playUci, posFromFen, type Color, type Ply } from '../chess/core';
import { seed } from '../db/local';
import type { GameRow, TimeClass } from '../db/types';

export const colorOf = (p: Partie, who: string): Color => (campDe(p, who) === 'noir' ? 'black' : 'white');
export const foeId = (p: Partie, me: string): string => (p.blanc === me ? p.noir : p.blanc);
export const foeName = (p: Partie, me: string): string => (p.blanc === me ? p.noir_nom : p.blanc_nom);
export const mineToMove = (p: Partie, me: string): boolean => p.statut === 'en-cours' && (listeCoups(p).length % 2 === 0) === (p.blanc === me);
export const outcomeOf = (p: Partie, me: string): 'gagne' | 'perdu' | 'nulle' =>
  p.resultat === '1/2-1/2' ? 'nulle' : (p.resultat === '1-0') === (p.blanc === me) ? 'gagne' : 'perdu';

/** Un point par victoire, un demi par nulle. */
export const score = (wins: number, draws: number): string => `${wins + Math.floor(draws / 2) || (draws % 2 ? '' : 0)}${draws % 2 ? '½' : ''}`;

export const REASONS: Record<Raison, string> = {
  mat: 'échec et mat', abandon: 'abandon', temps: 'temps écoulé', pat: 'pat', materiel: 'matériel insuffisant', repetition: 'triple répétition',
  '50coups': 'règle des 50 coups', accord: 'nulle d’un commun accord', 'temps-materiel': 'temps écoulé contre matériel insuffisant',
  refus: 'défi refusé', annulation: 'partie annulée',
};

/** Cadences proposées : minutes par joueur, puis secondes ajoutées à chaque coup. */
export const CADENCES: { id: string; minutes: number | null; inc: number }[] = [
  { id: '3+2', minutes: 3, inc: 2 }, { id: '5+0', minutes: 5, inc: 0 }, { id: '10+0', minutes: 10, inc: 0 },
  { id: '15+10', minutes: 15, inc: 10 }, { id: '30+0', minutes: 30, inc: 0 }, { id: 'libre', minutes: null, inc: 0 },
];
export const cadence = (minutes: number | null, inc: number): string => (minutes === null ? 'Sans limite' : inc ? `${minutes} | ${inc}` : `${minutes} min`);
export const cadenceOf = (p: Partie): string => cadence(p.base_ms === null ? null : p.base_ms / 60_000, p.inc_ms / 1000);

let last: Ply[] = [];
/** Coups UCI en demi-coups complets. Le début déjà connu n'est pas rejoué. */
export function pliesOf(ucis: string[]): Ply[] {
  let same = 0;
  while (same < last.length && same < ucis.length && last[same].uci === ucis[same]) same++;
  const out = last.slice(0, same);
  let pos = posFromFen(out.at(-1)?.fen ?? INITIAL_FEN);
  for (const u of ucis.slice(same)) {
    const r = playUci(pos, u);
    if (!r) break;
    out.push(r.ply);
    pos = r.pos;
  }
  last = out;
  return out;
}

/** Même découpage que Chess.com : durée estimée d'une partie de 40 coups. */
function timeClass(p: Partie): TimeClass | undefined {
  if (p.base_ms === null) return undefined;
  const s = p.base_ms / 1000 + 40 * (p.inc_ms / 1000);
  return s < 180 ? 'bullet' : s < 600 ? 'blitz' : 'rapid';
}

/** Une partie finie, au format des autres parties de l'app. */
export function toGame(p: Partie, me: string): Omit<GameRow, 'updatedAt' | 'dirty'> {
  const plies = pliesOf(listeCoups(p)).map((x, i) => ({ ...x, clock: p.pendules[i] === undefined ? undefined : p.pendules[i] / 1000 }));
  const at = p.fini_a ?? Date.parse(p.cree_a);
  const timeControl = p.base_ms === null ? undefined : `${p.base_ms / 1000}${p.inc_ms ? `+${p.inc_ms / 1000}` : ''}`;
  const end = p.raison ? REASONS[p.raison] : undefined;
  return {
    id: `ami-${p.id}`, source: 'ami', white: p.blanc_nom, black: p.noir_nom, result: p.resultat ?? '*', me: colorOf(p, me), playedAt: at, end,
    timeClass: timeClass(p), timeControl,
    pgn: buildPgn({
      Event: 'Partie entre amis', Site: 'Roque', Date: new Date(at).toISOString().slice(0, 10).replace(/-/g, '.'), White: p.blanc_nom, Black: p.noir_nom,
      Result: p.resultat ?? '*', TimeControl: timeControl ?? '-', ...(end ? { Termination: end } : {}),
    }, plies),
  };
}

/** Garde la partie avec les autres, une seule fois. Datée du défi : une analyse faite sur un autre appareil reste la plus récente. */
export const keepGame = (p: Partie, me: string): Promise<boolean> => seed('games', toGame(p, me), Math.min(Date.parse(p.cree_a), Date.now() - 1));
