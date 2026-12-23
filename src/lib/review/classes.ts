export type Cls =
  | 'brillant' | 'superbe' | 'meilleur' | 'excellent' | 'bon' | 'theorie' | 'force'
  | 'imprecision' | 'erreur' | 'manque' | 'gaffe';

export interface ClsInfo { label: string; many: string; color: string; glyph: string; bad?: boolean }

export const CLASSES: Record<Cls, ClsInfo> = {
  brillant: { label: 'Brillant', many: 'Brillants', color: '#16b3a6', glyph: '!!' },
  superbe: { label: 'Superbe', many: 'Superbes', color: '#4a90d9', glyph: '!' },
  meilleur: { label: 'Meilleur coup', many: 'Meilleurs', color: '#5fa53a', glyph: '★' },
  excellent: { label: 'Excellent', many: 'Excellents', color: '#7fb35a', glyph: '✓' },
  bon: { label: 'Bon', many: 'Bons', color: '#93a97e', glyph: '✓' },
  theorie: { label: 'Théorie', many: 'Théorie', color: '#b08a62', glyph: '≡' },
  force: { label: 'Forcé', many: 'Forcés', color: '#8d9299', glyph: '→' },
  imprecision: { label: 'Imprécision', many: 'Imprécisions', color: '#e8b931', glyph: '?!', bad: true },
  erreur: { label: 'Erreur', many: 'Erreurs', color: '#ec8a3a', glyph: '?', bad: true },
  manque: { label: 'Occasion ratée', many: 'Occasions ratées', color: '#e86a6a', glyph: '×', bad: true },
  gaffe: { label: 'Gaffe', many: 'Gaffes', color: '#d93a35', glyph: '??', bad: true },
};

export const ORDER: Cls[] = ['brillant', 'superbe', 'meilleur', 'excellent', 'bon', 'theorie', 'imprecision', 'erreur', 'manque', 'gaffe'];
