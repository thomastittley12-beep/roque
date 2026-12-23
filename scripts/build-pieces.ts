/** Génère les feuilles de style des jeux de pièces. Usage : tsx scripts/build-pieces.ts <dossier des SVG> */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const ROLES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
/** Le jeu CC0 de RhosGFX, en ivoire et charbon. */
const ROQUE: Record<string, Record<string, string>> = {
  w: { '#1a1a1a': '#3b352d', '#fff2d4': '#fffdf7', '#ffdfb5': '#f2ebdc', '#f4c38e': '#d8ccb4', '#eba969': '#c9bb9f' },
  b: { '#1a1a1a': '#171513', '#d1774b': '#625c55', '#bb5938': '#4f4a44', '#9c3d29': '#3a3632' },
};
const SETS: { id: string; from: string; map?: typeof ROQUE; out: string }[] = [
  { id: 'roque', from: 'rhosgfx', map: ROQUE, out: 'src/styles/pieces.css' },
  { id: 'brique', from: 'rhosgfx', out: 'public/pieces/brique.css' },
  { id: 'classique', from: 'cburnett', out: 'public/pieces/classique.css' },
  { id: 'chessnut', from: 'chessnut', out: 'public/pieces/chessnut.css' },
  { id: 'merida', from: 'merida', out: 'public/pieces/merida.css' },
];
for (const s of SETS) {
  const css: string[] = [];
  for (const c of ['w', 'b'] as const) {
    for (const [k, role] of Object.entries(ROLES)) {
      let svg = readFileSync(path.join(dir, `${s.from}-${c}${k}.svg`), 'utf8').replace(/ (data-name|style)="(Layer 2|color-scheme:light only)"/g, '').trim();
      for (const [a, b] of Object.entries(s.map?.[c] ?? {})) svg = svg.replaceAll(a, b);
      const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
      css.push(`[data-pieces='${s.id}'] .cg-wrap piece.${role}.${c === 'w' ? 'white' : 'black'}{background-image:url(${uri})}`);
    }
  }
  writeFileSync(s.out, css.join('\n') + '\n');
  console.log(s.id, (css.join('').length / 1024) | 0, 'Ko');
}
