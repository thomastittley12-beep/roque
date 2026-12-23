import type { Color } from '../lib/chess/core';

export interface CourseLine { name: string; moves: string; why: string }
export interface Course { id: string; name: string; me: Color; level: 1 | 2 | 3; idea: string; lines: CourseLine[] }

/** Lignes vérifiées par scripts/check-courses.ts : légales, solides, et un seul coup à retenir par position. */
export const COURSES: Course[] = [
  { id: 'italienne', name: 'Partie italienne', me: 'white', level: 1,
    idea: 'Tu vises f7, le point faible des noirs, tu roques vite et tu prépares d4. L’ouverture parfaite pour commencer.',
    lines: [
      { name: 'La ligne tranquille', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3', why: 'Tu construis lentement. c3 prépare d4, et h3 empêche un fou de clouer ton cavalier.' },
      { name: 'Contre les deux cavaliers', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 a4', why: 'd3 protège e4 une fois pour toutes. Ensuite tu gagnes de la place à l’aile dame.' },
      { name: 'Le fou en c5 et ...d6', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 d6 d4 exd4 cxd4 Bb6 Nc3 Nf6 O-O', why: 'Les noirs n’attaquent pas e4 : tu prends tout le centre avec d4.' },
      { name: 'La défense hongroise', moves: 'e4 e5 Nf3 Nc6 Bc4 Be7 d4 d6 O-O Nf6 Nc3', why: 'Les noirs jouent passivement : occupe le centre tout de suite.' },
    ] },
  { id: 'londres', name: 'Système de Londres', me: 'white', level: 1,
    idea: 'Presque les mêmes coups contre tout : d4, Ff4, e3, c3, puis tes cavaliers. Peu à apprendre, difficile à punir.',
    lines: [
      { name: 'La formation complète', moves: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3', why: 'Le fou sort avant e3, sinon il reste enfermé. Bg3 garde une structure saine si les noirs échangent.' },
      { name: 'La dame noire en b6', moves: 'd4 d5 Bf4 c5 e3 Nc6 c3 Qb6 Qb3 c4 Qc2', why: 'Les noirs attaquent b2 : tu réponds avec ta propre dame, sans perdre de temps.' },
      { name: 'Contre le fianchetto', moves: 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3 Nbd7 O-O', why: 'h3 garde une case de retraite pour ton fou en h2.' },
      { name: 'Le fou noir en f5', moves: 'd4 d5 Bf4 Bf5 e3 e6 c4 Nf6 Nc3', why: 'Le fou parti, b7 et d5 sont plus faibles : attaque avec c4.' },
    ] },
  { id: 'gambit-dame', name: 'Gambit dame', me: 'white', level: 2,
    idea: 'Tu offres le pion c4 pour dominer le centre. Si les noirs le prennent, tu le récupères presque toujours.',
    lines: [
      { name: 'Refusé, la ligne classique', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3', why: 'Le clouage en g5 met la pression sur d5, et ta tour s’installe sur la colonne c.' },
      { name: 'Accepté', moves: 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 Bb3', why: 'Tu récupères le pion avec ton fou, déjà bien placé.' },
      { name: 'Accepté, et les noirs s’accrochent', moves: 'd4 d5 c4 dxc4 Nf3 b5 a4 c6 axb5 cxb5 e3 Bb7 b3', why: 'Garder le pion coûte cher : a4 puis b3 détruisent la chaîne de pions.' },
      { name: 'La défense slave', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O', why: 'a4 empêche ...b5 : tu reprends le pion tranquillement.' },
    ] },
  { id: 'espagnole', name: 'Partie espagnole', me: 'white', level: 3,
    idea: 'Tu mets la pression sur le cavalier qui défend e5. La plus riche des ouvertures classiques.',
    lines: [
      { name: 'La ligne fermée', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3', why: 'Tu prépares d4 sans te presser. h3 évite le clouage de ton cavalier.' },
      { name: 'L’espagnole ouverte', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6 c3', why: 'Les noirs prennent e4, mais tu récupères e5 avec un beau centre.' },
      { name: 'La défense berlinoise', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 Re1 Nd6 Nxe5 Be7 Bf1 Nxe5 Rxe5 O-O d4', why: 'Une version simple : ta tour et ton pion d4 te donnent un petit avantage durable.' },
    ] },
  { id: 'viennoise', name: 'Partie viennoise', me: 'white', level: 2,
    idea: 'Le cavalier sort en c3 pour garder f4 en réserve. Peu connue, donc très efficace à ton niveau.',
    lines: [
      { name: 'Le gambit viennois', moves: 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3', why: 'Les noirs répondent bien avec ...d5. Tu obtiens un centre solide et une attaque facile.' },
      { name: 'Les noirs prennent en f4', moves: 'e4 e5 Nc3 Nf6 f4 exf4 e5 Qe7 Qe2 Ng8 Nf3', why: 'e5 chasse le cavalier, qui doit retourner chez lui. Tu as déjà deux temps d’avance.' },
      { name: 'La version calme', moves: 'e4 e5 Nc3 Nc6 Bc4 Nf6 d3 Bc5 f4 d6 Nf3', why: 'Ton fou vise f7 et le pion f4 ouvre la colonne pour ta tour.' },
    ] },
  { id: 'anti-sicilienne', name: 'Contre la sicilienne : l’Alapin', me: 'white', level: 2,
    idea: 'Avec c3, tu prépares d4 et tu évites des dizaines de variantes que ton adversaire connaît par cœur.',
    lines: [
      { name: '...Cf6, la plus courante', moves: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5', why: 'Tu gagnes du temps sur le cavalier, puis ton fou le cloue ou l’échange.' },
      { name: '...d5', moves: 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 Nc6 Be2 e6 O-O', why: 'La dame noire est sortie tôt. Développe-toi, elle devra bientôt bouger encore.' },
      { name: '...e6', moves: 'e4 c5 c3 e6 d4 d5 e5 Nc6 Nf3 Qb6 a3', why: 'Tu retrouves une française d’avance. a3 prépare b4 et protège ton centre.' },
    ] },
  { id: 'anti-francaise', name: 'Contre la française : l’avance', me: 'white', level: 1,
    idea: 'Tu fermes le centre avec e5. Tes pièces ont de la place, celles des noirs étouffent.',
    lines: [
      { name: 'La ligne principale', moves: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6 b4 cxd4 cxd4 Nf5 Bb2', why: 'Les noirs attaquent d4 de partout. b4 et Bb2 le protègent durablement.' },
      { name: '...Fd7', moves: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Bd7 Be2 Nge7 O-O', why: 'Rien ne presse : roque, ton centre tient tout seul.' },
    ] },
  { id: 'anti-caro', name: 'Contre la Caro-Kann : l’échange', me: 'white', level: 1,
    idea: 'Tu échanges en d5, puis tu places ton fou en d3 et l’autre en f4. Simple, solide, avec des plans clairs.',
    lines: [
      { name: 'La ligne principale', moves: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7 Nd2 e6 Ngf3', why: 'Ta dame vise b7 et d5, et ton fou f4 regarde toute la diagonale.' },
      { name: '...g6', moves: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 g6 Nf3 Bg7 O-O Nf6 Bf4', why: 'Même plan : roque et garde l’œil sur la case e5.' },
    ] },
  { id: 'pieges', name: 'Pièges à connaître', me: 'white', level: 1,
    idea: 'Trois suites où ton adversaire se trompe d’un coup très naturel. À reconnaître, des deux côtés de l’échiquier.',
    lines: [
      { name: 'Le mat de Légal', moves: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#', why: 'Le cavalier cloué bouge quand même ! Si les noirs prennent ta dame, trois pièces légères donnent mat.' },
      { name: 'L’attaque du foie frit', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3', why: 'Tu sacrifies un cavalier pour attirer le roi au centre. Le cavalier d5 est cloué et attaqué trois fois.' },
      { name: 'Le pion e5 mal défendu', moves: 'e4 e5 Nf3 f6 Nxe5 fxe5 Qh5+ g6 Qxe5+ Qe7 Qxh8', why: '...f6 est une vraie faiblesse. Le sacrifice du cavalier gagne la tour.' },
    ] },
  { id: 'e4e5-noirs', name: 'Répondre à 1.e4 par 1...e5', me: 'black', level: 1,
    idea: 'Ta base avec les noirs : tu prends ta part du centre et tu sors tes pièces. Avec la réponse au mat du berger.',
    lines: [
      { name: 'Contre le mat du berger', moves: 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6 Qb3 Nd4', why: 'Protège e5, chasse la dame avec g6, bloque avec Cf6. Ton cavalier en d4 attaque la dame et tout s’écroule.' },
      { name: 'Contre l’italienne', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O', why: 'Symétrique et sain. Ensuite, a6 et Ba7 mettent ton fou à l’abri.' },
      { name: 'Contre l’espagnole', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O', why: 'Tu demandes au fou ce qu’il veut, puis tu protèges e5 et tu roques.' },
      { name: 'Contre l’écossaise', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5', why: 'Tu contre-attaques e4. La dame en e7 cloue le pion e5 sur sa propre dame.' },
      { name: 'Contre le gambit roi', moves: 'e4 e5 f4 exf4 Nf3 d5 exd5 Nf6 Bb5+ c6 dxc6 Nxc6', why: 'Rends le pion pour te développer vite : c’est le roi blanc qui est exposé.' },
    ] },
  { id: 'caro-kann', name: 'Défense Caro-Kann', me: 'black', level: 2,
    idea: 'Contre 1.e4 : solide comme un roc, et ton fou de cases blanches sort avant de fermer la porte.',
    lines: [
      { name: 'La ligne classique', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6', why: 'Ton fou sort, puis tu l’échanges. Il ne te reste que des pièces utiles.' },
      { name: 'L’avance', moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 Nd7 O-O Ne7', why: 'Le fou sort avant ...e6 : c’est toute la différence avec la française. Ensuite, ...c5 attaque le centre.' },
      { name: 'L’échange', moves: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7', why: 'Ton fou gêne le développement blanc, et ta dame protège b7.' },
    ] },
  { id: 'scandinave', name: 'Défense scandinave', me: 'black', level: 1,
    idea: 'Contre 1.e4 : tu attaques le centre dès le premier coup, et tu joues presque toujours les mêmes positions.',
    lines: [
      { name: 'La ligne principale', moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6', why: '...c6 offre une retraite à ta dame, et ton fou sort avant ...e6.' },
      { name: 'Les blancs n’attaquent pas la dame', moves: 'e4 d5 exd5 Qxd5 Nf3 Nf6 d4 Bg4 Be2 Nc6 O-O O-O-O', why: 'Développe-toi vite, roque du côté dame et mets la pression sur d4.' },
      { name: 'Les blancs avancent en e5', moves: 'e4 d5 e5 c5 Nf3 Nc6 Bb5 Bg4', why: 'Une bonne française, avec ton fou déjà dehors.' },
    ] },
  { id: 'sicilienne', name: 'Sicilienne : dragon accéléré', me: 'black', level: 3,
    idea: 'Contre 1.e4 : un jeu déséquilibré dès le début. Ton fou en g7 balaie toute la grande diagonale.',
    lines: [
      { name: 'La ligne principale', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O Bb3 d6', why: 'Tu roques vite et tu gardes ...d5 en réserve.' },
      { name: 'L’étau Maróczy', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Nf6 Nc3 d6 Be2 Nxd4 Qxd4 Bg7', why: 'Les blancs prennent de l’espace. Échange un cavalier pour mieux respirer.' },
      { name: 'Contre l’Alapin', moves: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6', why: 'Attaque tout de suite le centre blanc, avant qu’il ne soit soutenu.' },
    ] },
  { id: 'd4-noirs', name: 'Répondre à 1.d4 : gambit dame refusé', me: 'black', level: 1,
    idea: 'La réponse la plus saine à 1.d4. Tu tiens le centre, tu roques, et tu gagnes même une pièce si ton adversaire est gourmand.',
    lines: [
      { name: 'La ligne classique', moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bg5 O-O e3 h6 Bh4 b6', why: '...h6 demande au fou de choisir, puis ton fou dame ira en b7.' },
      { name: 'Le piège de l’éléphant', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8', why: 'Le cavalier semblait cloué ! Tu laisses ta dame une seconde, et tu ressors avec une pièce de plus.' },
      { name: 'Contre le Londres', moves: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O', why: '...c5 attaque le centre et ...Bd6 conteste le fou qui fait la force des blancs.' },
    ] },
  { id: 'est-indienne', name: 'Défense est-indienne', me: 'black', level: 3,
    idea: 'Tu laisses les blancs prendre le centre, puis tu le frappes avec ...e5 et tu attaques leur roi.',
    lines: [
      { name: 'La ligne classique', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7', why: 'Le centre se ferme : tu vas pousser ...f5 et attaquer à l’aile roi.' },
      { name: 'La variante Sämisch', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 c5', why: '...c5 est un gambit : si les blancs prennent, tes pièces deviennent très actives.' },
      { name: 'Contre le Londres', moves: 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3 c5', why: 'Même formation contre tout. ...c5 ouvre la diagonale de ton fou.' },
    ] },
];
