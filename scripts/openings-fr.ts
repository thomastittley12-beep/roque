/** Traduit les noms d'ouvertures (base Lichess, CC0) en français. */
const FAMILIES: Record<string, string> = {
  'Sicilian Defense': 'Défense sicilienne', 'Ruy Lopez': 'Partie espagnole', 'French Defense': 'Défense française',
  "Queen's Gambit": 'Gambit dame', 'Italian Game': 'Partie italienne', 'English Opening': 'Ouverture anglaise',
  "King's Gambit": 'Gambit roi', "King's Indian Defense": 'Défense est-indienne', 'Nimzo-Indian Defense': 'Défense nimzo-indienne',
  "Queen's Pawn Game": 'Partie du pion dame', "Queen's Pawn": 'Partie du pion dame', 'Semi-Slav Defense': 'Défense semi-slave', 'Dutch Defense': 'Défense hollandaise',
  "Queen's Indian Defense": 'Défense ouest-indienne', "Queen's Indian Accelerated": 'Défense ouest-indienne accélérée',
  "Pseudo Queen's Indian Defense": 'Défense pseudo-ouest-indienne',
  'Scotch Game': 'Partie écossaise', 'Indian Defense': 'Défense indienne', 'Slav Defense': 'Défense slave', 'Slav Indian': 'Défense slave-indienne',
  "Petrov's Defense": 'Partie russe', 'Four Knights Game': 'Partie des quatre cavaliers', 'Three Knights Opening': 'Partie des trois cavaliers',
  'Scandinavian Defense': 'Défense scandinave', 'Vienna Game': 'Partie viennoise', "Bishop's Opening": 'Ouverture du fou',
  'Modern Defense': 'Défense moderne', "King's Pawn Game": 'Partie du pion roi', "King's Pawn Opening": 'Partie du pion roi', "King's Knight Opening": 'Partie du cavalier roi',
  'Pterodactyl Defense': 'Défense ptérodactyle', 'Catalan Opening': 'Ouverture catalane', 'Polish Opening': 'Ouverture polonaise', 'Polish Defense': 'Défense polonaise',
  'Bogo-Indian Defense': 'Défense bogo-indienne', "King's Indian Attack": 'Attaque est-indienne', 'Hungarian Opening': 'Ouverture hongroise',
  'Center Game': 'Partie du centre', 'Latvian Gambit': 'Gambit letton', 'Vienna Gambit': 'Gambit viennois', 'Old Indian Defense': 'Défense vieille-indienne',
  'Rat Defense': 'Défense du rat', 'Danish Gambit': 'Gambit danois', 'English Defense': 'Défense anglaise', 'Lion Defense': 'Défense du lion',
  'Neo-Grünfeld Defense': 'Défense néo-Grünfeld', 'Elephant Gambit': "Gambit de l'éléphant", 'London System': 'Système de Londres',
  'Portuguese Opening': 'Ouverture portugaise', 'Mexican Defense': 'Défense mexicaine', 'Kangaroo Defense': 'Défense kangourou',
  'Hippopotamus Defense': "Défense de l'hippopotame", 'East Indian Defense': 'Défense est-indienne orientale', 'Irish Gambit': 'Gambit irlandais',
  'Czech Defense': 'Défense tchèque', 'Australian Defense': 'Défense australienne', 'Basque Opening': 'Ouverture basque', 'English Orangutan': 'Orang-outan anglais',
  'Vulture Defense': 'Défense du vautour', 'Amazon Attack': "Attaque de l'amazone", 'Fried Fox Defense': 'Défense du renard frit',
  'Amsterdam Attack': "Attaque d'Amsterdam", 'Dresden Opening': 'Ouverture de Dresde', 'Montevideo Defense': 'Défense de Montevideo', 'Zaire Defense': 'Défense du Zaïre',
  'Bongcloud Attack': 'Attaque Bongcloud', 'Marienbad System': 'Système de Marienbad', 'Saragossa Opening': 'Ouverture de Saragosse', 'Valencia Opening': 'Ouverture de Valence',
  'Sodium Attack': 'Attaque du sodium', 'Global Opening': 'Ouverture globale', 'Canard Opening': 'Ouverture du canard', 'Lemming Defense': 'Défense du lemming',
  'Creepy Crawly Formation': 'Formation rampante', 'Formation': 'Formation', 'St. George Defense': 'Défense Saint-Georges',
};

type Noun = [fr: string, feminine: boolean];
const NOUNS: Record<string, Noun> = {
  Variation: ['variante', true], Variations: ['variantes', true], Defense: ['défense', true], Attack: ['attaque', true], Line: ['ligne', true],
  System: ['système', false], Gambit: ['gambit', false], Countergambit: ['contre-gambit', false], Counterattack: ['contre-attaque', true],
  Opening: ['ouverture', true], Formation: ['formation', true], Trap: ['piège', false], Bind: ['étau', false], Sacrifice: ['sacrifice', false],
  Transfer: ['transfert', false], Invitation: ['invitation', true], Game: ['partie', true], Order: ['ordre', false],
};

/** [masculin, féminin] ou un complément invariable. */
const WORDS: Record<string, [string, string] | string> = {
  Classical: ['classique', 'classique'], 'Semi-Classical': ['semi-classique', 'semi-classique'], Exchange: "d'échange", Advance: "d'avance", Main: ['principal', 'principale'],
  Fianchetto: 'du fianchetto', 'Double Fianchetto': 'du double fianchetto', Symmetrical: ['symétrique', 'symétrique'], Normal: ['normal', 'normale'], 'Two Knights': 'des deux cavaliers', 'Three Knights': 'des trois cavaliers',
  'Four Knights': 'des quatre cavaliers', 'Four Pawns': 'des quatre pions', 'Three Pawns': 'des trois pions', 'Two Pawns': 'des deux pions', Modern: ['moderne', 'moderne'], Dragon: 'du dragon', Orthodox: ['orthodoxe', 'orthodoxe'],
  Spanish: ['espagnol', 'espagnole'], Scandinavian: ['scandinave', 'scandinave'], Retreat: 'de retraite', Positional: ['positionnel', 'positionnelle'], Wing: "d'aile",
  Quiet: ['tranquille', 'tranquille'], Closed: ['fermé', 'fermée'], Open: ['ouvert', 'ouverte'], Traditional: ['traditionnel', 'traditionnelle'], Czech: ['tchèque', 'tchèque'],
  Russian: ['russe', 'russe'], Italian: ['italien', 'italienne'], French: ['français', 'française'], Polish: ['polonais', 'polonaise'], Dutch: ['hollandais', 'hollandaise'],
  Delayed: ['différé', 'différée'], 'Ultra-Delayed': ['ultra-différé', 'ultra-différée'], Accelerated: ['accéléré', 'accélérée'], Hyperaccelerated: ['hyper-accéléré', 'hyper-accélérée'], Old: ['ancien', 'ancienne'], Ancient: ['antique', 'antique'],
  'Poisoned Pawn': 'du pion empoisonné', Central: ['central', 'centrale'], Endgame: 'de finale', Knight: 'du cavalier', "Knight's": 'du cavalier', Bishop: 'du fou', "Bishop's": 'du fou', Queen: 'de la dame', "Queen's": 'de la dame', King: 'du roi',
  "King's": 'du roi', Rook: 'de la tour', Pawn: 'du pion', "King's Pawn": 'du pion roi', "Queen's Pawn": 'du pion dame', "King's Knight": 'du cavalier roi', "Queen's Knight": 'du cavalier dame', "King's Bishop": 'du fou roi', "Queen's Bishop": 'du fou dame',
  English: ['anglais', 'anglaise'], "King's English": 'anglaise du roi', Scotch: ['écossais', 'écossaise'], Sicilian: ['sicilien', 'sicilienne'], Vienna: ['viennois', 'viennoise'], Berlin: ['berlinois', 'berlinoise'],
  Eastern: ['oriental', 'orientale'], Western: ['occidental', 'occidentale'], Baltic: ['balte', 'balte'], Portuguese: ['portugais', 'portugaise'], Hungarian: ['hongrois', 'hongroise'], Swedish: ['suédois', 'suédoise'],
  Norwegian: ['norvégien', 'norvégienne'], Danish: ['danois', 'danoise'], Finnish: ['finlandais', 'finlandaise'], Austrian: ['autrichien', 'autrichienne'], Yugoslav: ['yougoslave', 'yougoslave'], Bulgarian: ['bulgare', 'bulgare'],
  Romanian: ['roumain', 'roumaine'], Argentine: ['argentin', 'argentine'], Brazilian: ['brésilien', 'brésilienne'], Mexican: ['mexicain', 'mexicaine'], American: ['américain', 'américaine'], Canadian: ['canadien', 'canadienne'],
  Chinese: ['chinois', 'chinoise'], Indian: ['indien', 'indienne'], 'Anglo-Indian': ['anglo-indien', 'anglo-indienne'], 'Anglo-Slav': ['anglo-slave', 'anglo-slave'], 'Anglo-Dutch': ['anglo-hollandais', 'anglo-hollandaise'], 'Anglo-Scandinavian': ['anglo-scandinave', 'anglo-scandinave'],
  Belgian: ['belge', 'belge'], Belgrade: 'de Belgrade', German: ['allemand', 'allemande'], Swiss: ['suisse', 'suisse'], Ukrainian: ['ukrainien', 'ukrainienne'], Georgian: ['géorgien', 'géorgienne'], Serbian: ['serbe', 'serbe'], Croatian: ['croate', 'croate'],
  Catalan: ['catalan', 'catalane'], 'Neo-Catalan': ['néo-catalan', 'néo-catalane'], Slav: ['slave', 'slave'], 'Semi-Slav': ['semi-slave', 'semi-slave'], 'Semi-Tarrasch': 'semi-Tarrasch', Leningrad: 'de Leningrad', Moscow: 'de Moscou', 'St. Petersburg': 'de Saint-Pétersbourg',
  London: 'de Londres', Paris: 'de Paris', Venice: 'de Venise', Zurich: 'de Zurich', Carlsbad: 'de Carlsbad', Marienbad: 'de Marienbad', Hastings: 'de Hastings', Amsterdam: "d'Amsterdam", Barmen: 'de Barmen', 'Cambridge Springs': 'Cambridge Springs', Budapest: 'de Budapest',
  Stonewall: 'stonewall', Bayonet: 'de la baïonnette', Hedgehog: 'du hérisson', Lion: 'du lion', "Lion's": 'du lion', Wolf: 'du loup', Elephant: "de l'éléphant", Kangaroo: 'kangourou', Spike: 'de la pointe', Snake: 'du serpent',
  "King's Indian": ['est-indien', 'est-indienne'], "Queen's Indian": ['ouest-indien', 'ouest-indienne'], 'Nimzo-Indian': ['nimzo-indien', 'nimzo-indienne'], 'Old Indian': ['vieil-indien', 'vieille-indienne'], Bavarian: ['bavarois', 'bavaroise'],
  'Anti-Classical': ['anti-classique', 'anti-classique'], Standard: ['standard', 'standard'], 'Full Symmetry': 'de symétrie complète', Compromised: ['compromis', 'compromise'], Chameleon: 'du caméléon',
  Trap: 'du piège', Double: ['double', 'double'], Sharp: ['aigu', 'aiguë'], Solid: ['solide', 'solide'], Flexible: ['souple', 'souple'], Improved: ['amélioré', 'améliorée'], Improper: ['irrégulier', 'irrégulière'], Extended: ['étendu', 'étendue'], Long: ['long', 'longue'], Short: ['court', 'courte'], Pin: 'du clouage',
  Restricted: ['restreint', 'restreinte'], Reversed: ['inversé', 'inversée'], Inverted: ['inversé', 'inversée'], Mirror: 'miroir', New: ['nouveau', 'nouvelle'], Early: ['précoce', 'précoce'], Late: ['tardif', 'tardive'], Forced: ['forcé', 'forcée'],
  Development: 'de développement', Prophylactic: ['prophylactique', 'prophylactique'], Aggressive: ['agressif', 'agressive'], Lasker: 'Lasker', Center: 'du centre', Botvinnik: 'Botvinnik', "Fool's Mate": 'du mat du lion', 'Sea-Cadet Mate': 'du mat de Légal',
  Anti: 'anti', Blackburne: 'Blackburne', Medusa: 'Méduse', Drunken: ['ivre', 'ivre'], Crab: 'du crabe', Bird: 'Bird', Tiger: 'du tigre', Pelikan: 'Pelikan', Counterattack: 'de contre-attaque', Countergambit: 'du contre-gambit',
  Gambit: 'du gambit', Attack: "d'attaque", Defense: 'de défense', Fortress: 'de la forteresse', Bongcloud: 'Bongcloud', Nordic: ['nordique', 'nordique'], International: ['international', 'internationale'],
};

const WHOLE: Record<string, [string, string] | string> = {
  Open: ['ouvert', 'ouverte'], Closed: ['fermé', 'fermée'], Classical: ['classique', 'classique'], Dragon: 'dragon', Sicilian: 'sicilienne', Western: ['occidental', 'occidentale'], Eastern: ['oriental', 'orientale'], Central: ['central', 'centrale'],
  Fianchetto: 'fianchetto', Spanish: 'espagnole', Grünfeld: 'Grünfeld', 'Semi-Slav': 'semi-slave', Accepted: ['accepté', 'acceptée'], Declined: ['refusé', 'refusée'], 'Main Line': 'ligne principale', 'Accelerated Dragon': 'dragon accéléré',
  'Hyperaccelerated Dragon': 'dragon hyper-accéléré', 'Old Benoni': 'Benoni ancienne', 'Czech Benoni': 'Benoni tchèque', 'Reversed Closed Sicilian': 'sicilienne fermée inversée', 'Reversed Sicilian': 'sicilienne inversée', 'Three Knights': 'trois cavaliers', 'Four Knights': 'quatre cavaliers',
  'Reversed Dragon': 'dragon inversé', "Fool's Mate": 'mat du sot', "Scholar's Mate": 'mat du berger', 'with Max Lange Defense': 'avec la défense Max Lange', "Legal Trap": 'piège de Légal',
  'Two Knights': 'deux cavaliers', 'Anti-Grünfeld': 'anti-Grünfeld', 'Pseudo-Catalan': 'pseudo-catalane', 'Dragon Transfer': 'transfert dragon', 'Marshall Defense': 'défense Marshall',
};
const SUFFIX: Record<string, [string, string]> = {
  Accepted: ['accepté', 'acceptée'], Declined: ['refusé', 'refusée'], Deferred: ['différé', 'différée'], Reversed: ['inversé', 'inversée'], Delayed: ['différé', 'différée'], Refused: ['refusé', 'refusée'],
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pickForm = (w: [string, string] | string, fem: boolean) => (typeof w === 'string' ? w : w[fem ? 1 : 0]);
const known = <T,>(o: Record<string, T>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);

function modifiers(phrase: string, fem: boolean): string {
  const whole = known(WORDS, phrase);
  if (whole) return pickForm(whole, fem);
  const tokens = phrase.split(' ');
  const comp: string[] = [];
  const proper: string[] = [];
  const adj: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const two = known(WORDS, tokens.slice(i, i + 2).join(' '));
    const hit = tokens[i + 1] && two ? two : known(WORDS, tokens[i]);
    if (tokens[i + 1] && two) i++;
    if (!hit) proper.push(tokens[i].replace(/['’]s$/, ''));
    else if (typeof hit === 'string') comp.push(hit);
    else adj.unshift(pickForm(hit, fem));
  }
  return [...comp, ...proper, ...adj].join(' ');
}

function phrase(p: string, famFem: boolean): string {
  const w = known(WHOLE, p);
  if (w) return pickForm(w, famFem);
  if (p.startsWith('with ')) return `avec ${p.slice(5).replace(/^\.\.\.? ?/, '…')}`;
  if (/^(King's|Queen's) English Variation$/.test(p)) return p.startsWith('K') ? 'variante anglaise du roi' : 'variante anglaise de la dame';
  const tokens = p.split(' ');
  let suffix: [string, string] | undefined;
  while (tokens.length > 1 && known(SUFFIX, tokens[tokens.length - 1])) suffix = SUFFIX[tokens.pop()!];
  const noun = known(NOUNS, tokens[tokens.length - 1]);
  if (!noun) {
    const base = known(WHOLE, tokens.join(' '));
    const kept = base ? pickForm(base, famFem) : p === tokens.join(' ') ? p : tokens.join(' ');
    return suffix ? `${kept} ${suffix[famFem ? 1 : 0]}` : kept;
  }
  const rest = tokens.slice(0, -1).join(' ');
  return [noun[0], rest && modifiers(rest, noun[1]), suffix && suffix[noun[1] ? 1 : 0]].filter(Boolean).join(' ');
}

const FEM_START = /^(Défense|Partie|Ouverture|Attaque|Formation)/;

function family(f: string): string {
  const direct = known(FAMILIES, f);
  if (direct) return direct;
  const m = /^(.*) (Accepted|Declined)$/.exec(f);
  if (m) {
    const base = family(m[1]);
    return `${base} ${SUFFIX[m[2]][FEM_START.test(base) ? 1 : 0]}`;
  }
  return cap(phrase(f, true));
}

export function frenchOpening(name: string): string {
  const cut = name.indexOf(':');
  const head = cut < 0 ? name : name.slice(0, cut);
  const [fam, ...extra] = head.split(', ');
  const f = family(fam);
  const fem = FEM_START.test(f);
  const tail = [...extra, ...(cut < 0 ? [] : name.slice(cut + 1).trim().split(', '))].map((p) => phrase(p.trim(), fem));
  return tail.length ? `${f} : ${tail.join(', ')}` : f;
}
