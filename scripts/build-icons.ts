/** Dessine les icônes de l’app et les aperçus des jeux de pièces. Usage : npx tsx scripts/build-icons.ts */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { Mascot } from '../src/components/Mascot';

const inner = renderToStaticMarkup(createElement(Mascot, { mood: 'fier', size: 64 })).replace(/^<svg[^>]*>|<\/svg>$/g, '');
/** `pad` : marge autour de la tour, en part de l'icône. */
const icon = (pad: number, round: number) => {
  const s = 512 * (1 - 2 * pad);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${round}" fill="#2f6d3e"/><path d="M0 0h256v256H0zM256 256h256v256H256z" fill="#4d9a5b" ${round ? 'clip-path="url(#c)"' : ''}/>${round ? `<clipPath id="c"><rect width="512" height="512" rx="${round}"/></clipPath>` : ''}<svg x="${512 * pad}" y="${512 * pad + 6}" width="${s}" height="${s}" viewBox="6 8 60 60">${inner}</svg></svg>`;
};
writeFileSync('public/icones/roque.svg', icon(0.1, 112));
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, svg] of [['180', 180, icon(0.11, 0)], ['192', 192, icon(0.1, 112)], ['512', 512, icon(0.1, 112)], ['masque', 512, icon(0.2, 0)]] as const) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body>`);
  await page.screenshot({ path: `public/icones/${name}.png`, omitBackground: true });
}
await browser.close();

// Aperçus : un cavalier blanc et une dame noire de chaque jeu.
const css = (f: string) => readFileSync(f, 'utf8');
const uri = (sheet: string, role: string, color: string) => sheet.match(new RegExp(`piece\\.${role}\\.${color}\\{background-image:url\\(([^)]+)\\)`))![1];
for (const [id, file] of [['roque', 'src/styles/pieces.css'], ...['brique', 'classique', 'chessnut', 'merida'].map((x) => [x, `public/pieces/${x}.css`])]) {
  const s = css(file);
  writeFileSync(path.join('public/pieces', `${id}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 136 68"><image width="68" height="68" href="${uri(s, 'knight', 'white')}"/><image x="68" width="68" height="68" href="${uri(s, 'queen', 'black')}"/></svg>`);
}
console.log('icônes et aperçus prêts');
