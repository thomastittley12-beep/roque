/** Extrait les formes des pièces CC0 de RhosGFX pour dessiner les personnages. Usage : tsx scripts/build-shapes.ts <dossier des SVG> */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const KEY: Record<string, string> = { '#1a1a1a': 'o', '#d1774b': 'l', '#bb5938': 'm', '#9c3d29': 'd' };
const out: Record<string, string> = {};
for (const [k, role] of Object.entries({ K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' })) {
  const svg = readFileSync(path.join(process.argv[2], `rhosgfx-b${k}.svg`), 'utf8');
  const cls = Object.fromEntries([...svg.matchAll(/\.(cls-\d)\{fill:(#[0-9a-f]+)\}/g)].map((m) => [m[1], m[2]]));
  const shapes = [...svg.matchAll(/<(path|circle|rect|ellipse) [^>]*\/>/g)].map((m) => m[0]
    .replace(/class="(cls-\d)"/, (_, c) => `fill="{${KEY[cls[c]]}}"`)
    .replace(/style="fill:(#[0-9a-f]+)"/, (_, c) => `fill="{${KEY[c]}}"`));
  if (shapes.some((s) => !/fill="\{[olmd]\}"/.test(s))) throw new Error(`Couleur inconnue : ${role}`);
  out[role] = shapes.join('');
}
writeFileSync('src/components/shapes.ts', `/** Formes des pièces de RhosGFX (domaine public). Généré par scripts/build-shapes.ts. */\nexport const SHAPES: Record<string, string> = ${JSON.stringify(out)};\n`);
console.log(Object.entries(out).map(([r, p]) => `${r}:${(p.match(/fill/g) ?? []).length}`).join(' '));
