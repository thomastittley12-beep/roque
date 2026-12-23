import type { Bot } from './bots';

type Moment = 'debut' | 'echec' | 'prise' | 'gagne' | 'perdu' | 'nulle';
const COMMON: Record<Moment, string[]> = {
  debut: ['Bonne partie !'],
  echec: ['Échec !', 'Échec. Ton roi a chaud ?', 'Attention à ton roi.'],
  prise: ['Je prends.', 'Merci pour ça !', 'Ça, c’est à moi.'],
  gagne: ['Bien joué quand même. On remet ça ?', 'Je l’ai eue, celle-là !'],
  perdu: ['Bravo, je n’ai rien vu venir !', 'Belle partie. Tu l’as méritée.'],
  nulle: ['Match nul. On est de force égale !'],
};
const OWN: Record<string, Partial<Record<Moment, string[]>>> = {
  'ti-poil': { debut: ['Salut ! Le cheval, ça bouge en L, hein ?'], echec: ['Euh… échec, je pense ?'], prise: ['Oh ! Je pouvais prendre ça ?'], gagne: ['J’ai gagné ?! Pour vrai ?'], perdu: ['Oups. J’ai encore rien vu venir.'] },
  maude: { debut: ['Tout ce qui traîne est à moi. Je t’avertis.'], prise: ['Miam.', 'Encore une ! Merci.'], perdu: ['J’aurais peut-être dû réfléchir avant de prendre…'] },
  gustave: { debut: ['Ma dame est prête. Et la tienne ?'], echec: ['Ma dame te dit bonjour !'], perdu: ['Ma pauvre dame… Je la sors trop tôt, je sais.'] },
  rosalie: { debut: ['Mes pions avancent. Ils ne savent faire que ça.'], perdu: ['La vague s’est cassée. Bien défendu !'] },
  emile: { debut: ['Mes cavaliers ont mangé leur avoine ce matin.'], echec: ['Échec, au galop !'], gagne: ['Une fourchette, et c’est réglé.'] },
  oceane: { debut: ['Où vas-tu cacher ton roi ? Je le trouverai.'], echec: ['Le voilà, ton roi. Échec !'], perdu: ['Tu as survécu à la tempête. Chapeau.'] },
  fernand: { debut: ['On échange tout et on se retrouve en finale ?'], prise: ['Échange équitable, non ?'], gagne: ['Les finales, c’est mon jardin.'] },
  beatrice: { debut: ['Prends ton temps. Moi, j’attends ton erreur.'], gagne: ['Il suffisait d’attendre.'], perdu: ['Tu as trouvé la fissure dans mon mur. Bravo.'] },
  victor: { debut: ['Reculer ? Connais pas.'], echec: ['En avant ! Échec.'], perdu: ['Au moins, je suis tombé en attaquant.'] },
  simone: { debut: ['Bonjour. Je joue pour gagner, sans rancune.'], gagne: ['Une petite imprécision a suffi.'], perdu: ['Impressionnant. On ne me bat pas souvent.'] },
  stockfish: { debut: ['Calcul en cours. Bonne chance, humain.'], echec: ['Échec. Prévu depuis neuf coups.'], gagne: ['Résultat conforme aux prévisions.'], perdu: ['Erreur : défaite non prévue. Félicitations.'] },
};
export function botLine(b: Bot, m: Moment): string {
  const list = OWN[b.id]?.[m] ?? COMMON[m];
  return list[Math.floor(Math.random() * list.length)];
}
