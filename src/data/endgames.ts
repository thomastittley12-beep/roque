import type { Color } from '../lib/chess/core';

export interface Endgame {
  id: string;
  title: string;
  group: 'Mats de base' | 'Finales de pions' | 'Finales de pièces' | 'À savoir annuler';
  fen: string;
  me: Color;
  goal: 'gagner' | 'annuler';
  level: 1 | 2 | 3;
  /** L'idée à retenir, avant de commencer. */
  idea: string;
}

/** Positions vérifiées par scripts/check-endgames.ts. */
export const ENDGAMES: Endgame[] = [
  { id: 'deux-tours', title: 'Mat des deux tours', group: 'Mats de base', me: 'white', goal: 'gagner', level: 1, fen: '8/8/8/4k3/8/8/8/RR4K1 w - - 0 1',
    idea: 'Les tours montent comme un escalier : l’une coupe une rangée, l’autre donne échec sur la suivante. Si le roi s’approche d’une tour, envoie-la à l’autre bout.' },
  { id: 'dame', title: 'Mat avec la dame', group: 'Mats de base', me: 'white', goal: 'gagner', level: 1, fen: '8/8/8/2k5/8/8/8/4K2Q w - - 0 1',
    idea: 'Avec ta dame, enferme le roi dans un rectangle de plus en plus petit. Puis amène ton roi. Attention au pat : laisse toujours une case au roi tant que tu ne mates pas.' },
  { id: 'tour', title: 'Mat avec la tour', group: 'Mats de base', me: 'white', goal: 'gagner', level: 2, fen: '8/8/8/3k4/8/8/8/4K2R w - - 0 1',
    idea: 'La tour coupe le roi, ton roi gagne du terrain. Quand les rois se font face, un échec de tour le fait reculer d’une rangée.' },
  { id: 'deux-fous', title: 'Mat des deux fous', group: 'Mats de base', me: 'white', goal: 'gagner', level: 3, fen: '8/8/8/3k4/8/8/8/2B1KB2 w - - 0 1',
    idea: 'Les deux fous côte à côte forment un mur de diagonales. Pousse le roi vers un coin, avec l’aide de ton roi.' },
  { id: 'carre', title: 'La règle du carré', group: 'Finales de pions', me: 'white', goal: 'gagner', level: 1, fen: '8/8/8/k7/6P1/8/8/6K1 w - - 0 1',
    idea: 'Imagine un carré dont le côté va du pion à la promotion. Si le roi adverse ne peut pas y entrer, pousse : il n’arrivera jamais à temps.' },
  { id: 'roi-devant', title: 'Le roi devant son pion', group: 'Finales de pions', me: 'white', goal: 'gagner', level: 1, fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    idea: 'Ton roi est sur la sixième rangée, devant son pion : c’est gagné, peu importe à qui de jouer. Écarte le roi adverse et pousse.' },
  { id: 'opposition', title: 'L’opposition', group: 'Finales de pions', me: 'white', goal: 'gagner', level: 2, fen: '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1',
    idea: 'Le roi passe avant le pion. Place-toi face au roi adverse, une case entre vous, quand c’est à lui de jouer : il devra céder le passage.' },
  { id: 'pion-eloigne', title: 'Le pion passé éloigné', group: 'Finales de pions', me: 'white', goal: 'gagner', level: 2, fen: '8/8/4k1p1/7p/P3K2P/6P1/8/8 w - - 0 1',
    idea: 'Ton pion éloigné sert d’appât. Pendant que le roi adverse court l’arrêter, le tien va manger les pions de l’autre côté.' },
  { id: 'percee', title: 'La percée', group: 'Finales de pions', me: 'white', goal: 'gagner', level: 3, fen: '8/ppp5/8/PPP5/8/7k/8/7K w - - 0 1',
    idea: 'Trois pions contre trois : sacrifie celui du milieu, puis un autre. Le dernier file à dame.' },
  { id: 'lucena', title: 'La position de Lucena', group: 'Finales de pièces', me: 'white', goal: 'gagner', level: 3, fen: '6K1/4k1P1/8/8/8/8/7r/5R2 w - - 0 1',
    idea: 'Construis un pont : ta tour monte sur la quatrième rangée. Elle protégera ton roi des échecs quand il sortira.' },
  { id: 'dame-pion', title: 'Dame contre pion presque arrivé', group: 'Finales de pièces', me: 'white', goal: 'gagner', level: 3, fen: 'K7/8/8/8/7Q/8/2kp4/8 w - - 0 1',
    idea: 'Donne des échecs qui forcent le roi à se mettre devant son propre pion. À chaque fois qu’il s’y bloque, ton roi avance d’une case.' },
  { id: 'opposition-defense', title: 'Tenir contre un pion', group: 'À savoir annuler', me: 'black', goal: 'annuler', level: 1, fen: '8/8/4k3/8/4P3/4K3/8/8 b - - 0 1',
    idea: 'Reste devant le pion. Quand il faut reculer, recule tout droit : tu pourras reprendre l’opposition au coup suivant.' },
  { id: 'pion-bord', title: 'Le pion du bord', group: 'À savoir annuler', me: 'black', goal: 'annuler', level: 1, fen: '8/8/3k4/8/P7/1K6/8/8 b - - 0 1',
    idea: 'Contre un pion du bord, cours te cacher dans le coin. Une fois là, ton adversaire ne peut plus t’en sortir : c’est nulle.' },
  { id: 'mauvais-fou', title: 'Le mauvais fou', group: 'À savoir annuler', me: 'black', goal: 'annuler', level: 2, fen: '8/8/8/5k2/7P/6K1/8/5B2 b - - 0 1',
    idea: 'Le fou ne contrôle pas la case de promotion. Va te cacher dans le coin : même avec un fou de plus, ton adversaire ne peut pas t’en déloger.' },
  { id: 'philidor', title: 'La défense Philidor', group: 'À savoir annuler', me: 'black', goal: 'annuler', level: 2, fen: '4k3/R7/7r/3KP3/8/8/8/8 b - - 0 1',
    idea: 'Garde ta tour sur la sixième rangée pour bloquer le roi adverse. Dès que le pion avance, descends-la tout en bas et donne des échecs par-derrière.' },
  { id: 'reti', title: 'L’étude de Réti', group: 'À savoir annuler', me: 'white', goal: 'annuler', level: 3, fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1',
    idea: 'Tout semble perdu. Mais ton roi peut poursuivre deux buts à la fois : avance en diagonale, vers le pion adverse et vers le tien.' },
];
