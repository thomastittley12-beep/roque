import type { Tag } from '../chess/explain';

/** Causes d'erreurs, et le thème de problèmes qui les travaille. */
export const TAGS: Record<Tag, { label: string; theme: string }> = {
  'piece-en-prise': { label: 'Pièces en prise', theme: 'hangingPiece' },
  fourchette: { label: 'Fourchettes', theme: 'fork' },
  clouage: { label: 'Clouages', theme: 'pin' },
  decouverte: { label: 'Découvertes', theme: 'discoveredAttack' },
  enfilade: { label: 'Enfilades', theme: 'skewer' },
  piege: { label: 'Pièces piégées', theme: 'trappedPiece' },
  'mat-rate': { label: 'Mats ratés', theme: 'mate' },
  'mat-subi': { label: 'Mats subis', theme: 'defensiveMove' },
  tactique: { label: 'Autres tactiques', theme: 'middlegame' },
  occasion: { label: 'Occasions ratées', theme: 'crushing' },
  ouverture: { label: 'Ouverture', theme: 'opening' },
  roi: { label: 'Sécurité du roi', theme: 'exposedKing' },
  positionnel: { label: 'Placement', theme: 'quietMove' },
};
