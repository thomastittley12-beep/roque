import { moveNumber, plyColor, type Color, type Ply } from '../chess/core';
import { showSan } from '../chess/french';
import type { GameRow } from '../db/types';
import type { Mood } from '../../components/Mascot';
import type { Review } from './analyze';
import { expected, pct } from './score';

export interface Story { title: string; text: string; mood: Mood; at?: number }

/** Résumé d'une partie en deux phrases, à partir de la courbe. */
export function story(g: GameRow, startFen: string, plies: Ply[], r: Review): Story {
  const me: Color = g.me ?? 'white';
  const e = r.evals.map((x) => expected(x.s, me));
  const won = g.result === (me === 'white' ? '1-0' : '0-1');
  const lost = g.result === (me === 'white' ? '0-1' : '1-0');
  const acc = Math.round(r.accuracy[me]);
  const mineLoss = (i: number) => (plyColor(startFen, i) === me ? r.moves[i].loss : 0);
  const worst = r.moves.reduce((b, _, i) => (mineLoss(i) > mineLoss(b) ? i : b), 0);
  const foeWorst = r.moves.reduce((b, m, i) => (plyColor(startFen, i) !== me && m.loss > (plyColor(startFen, b) !== me ? r.moves[b].loss : -1) ? i : b), 0);
  const name = (i: number) => `${moveNumber(startFen, i)} ${showSan(plies[i].san)}`.replace('…', '… ').replace('.', '. ').replace(/ +/g, ' ');
  const peak = Math.max(...e.slice(0, -1));
  const low = Math.min(...e.slice(0, -1));
  const lowAt = e.indexOf(low);
  const star = r.moves.findIndex((m, i) => plyColor(startFen, i) === me && m.cls === 'brillant');

  if (won) {
    if (star >= 0) return { title: 'Quelle victoire !', text: `Ton coup ${name(star)} est brillant. Va le revoir.`, mood: 'fier', at: star };
    if (low < 0.25 && lowAt > 0) return { title: 'Victoire arrachée !', text: `Au plus bas, il te restait ${pct(low)} de chances. Tu n'as pas lâché.`, mood: 'surpris', at: lowAt - 1 };
    if (acc >= 88) return { title: 'Victoire propre !', text: `${acc} de précision : presque rien à redire.`, mood: 'fier' };
    if (r.moves[foeWorst]?.loss >= 0.15) return { title: 'Bien joué !', text: `Le tournant : ton adversaire se trompe avec ${name(foeWorst)}, et tu gardes l'avantage.`, mood: 'content', at: foeWorst };
    return { title: 'Bien joué !', text: 'Tu as pris l’avantage petit à petit. Regardons où tu peux être encore plus précis.', mood: 'content' };
  }
  if (lost) {
    if (peak >= 0.75 && mineLoss(worst) >= 0.15) return { title: 'Tu la tenais !', text: `Tu avais jusqu'à ${pct(peak)} de chances. Tout bascule avec ${name(worst)}.`, mood: 'inquiet', at: worst };
    if (mineLoss(worst) >= 0.1) return { title: 'On apprend de celle-là.', text: `Le tournant de la partie : ${name(worst)}. C'est la première chose à revoir.`, mood: 'pensif', at: worst };
    return { title: 'Partie serrée.', text: 'Pas de grosse erreur : ton adversaire a accumulé de petits avantages.', mood: 'pensif' };
  }
  if (peak >= 0.8) return { title: 'Tu pouvais gagner !', text: `Tu as eu jusqu'à ${pct(peak)} de chances. Regardons où l'avantage s'est échappé.`, mood: 'pensif', at: mineLoss(worst) >= 0.1 ? worst : undefined };
  if (low <= 0.2) return { title: 'Demi-point sauvé !', text: `Tu étais à ${pct(low)} de chances et tu t'en sors.`, mood: 'content', at: lowAt - 1 };
  return { title: g.result === '*' ? 'Voici ton analyse.' : 'Partie équilibrée.', text: mineLoss(worst) >= 0.1 ? `Le coup à revoir : ${name(worst)}.` : 'Peu d’erreurs des deux côtés.', mood: 'content', at: mineLoss(worst) >= 0.1 ? worst : undefined };
}
