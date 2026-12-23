import { CLASSES, type Cls } from '../lib/review/classes';

const text = (s: string, size: number) =>
  `<text x="12" y="${12 + size * 0.36}" text-anchor="middle" font-family="Gabarito Variable, system-ui, sans-serif" font-weight="800" font-size="${size}" fill="#fff">${s}</text>`;
const stroke = (d: string, w = 2.6) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const GLYPHS: Record<Cls, string> = {
  brillant: text('!!', 15),
  superbe: text('!', 16),
  meilleur: '<path d="M12 5.2l2 4.3 4.7.6-3.5 3.2.9 4.7-4.1-2.3-4.1 2.3.9-4.7L5.3 10l4.7-.6z" fill="#fff"/>',
  excellent: stroke('M7.2 12.4l3.3 3.2 6.2-6.9'),
  bon: stroke('M8 12.3l2.8 2.7 5.2-5.8', 2.2),
  theorie: '<path d="M12 8.2c-1.4-1-3.3-1.4-5.4-1.3v8.7c2.1-.1 4 .3 5.4 1.3 1.4-1 3.3-1.4 5.4-1.3V6.900c-2.1-.1-4 .3-5.4 1.300z" fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 8.200v8.7" stroke="#fff" stroke-width="1.5"/>',
  force: stroke('M7 12h9.500M12.8 8.200l3.8 3.8-3.8 3.8', 2.4),
  imprecision: text('?!', 13.5),
  erreur: text('?', 16),
  manque: stroke('M8.3 8.300l7.4 7.400M15.7 8.300l-7.4 7.4', 2.8),
  gaffe: text('??', 13.5),
};

/** Pastille d'un coup, en SVG (viewBox 24). */
export const clsSvg = (c: Cls): string => `<circle cx="12" cy="12" r="11" fill="${CLASSES[c].color}"/>${GLYPHS[c]}`;

export function ClsIcon({ cls, size = 22 }: { cls: Cls; size?: number }) {
  return <svg className="cls" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={CLASSES[cls].label} dangerouslySetInnerHTML={{ __html: clsSvg(cls) }} />;
}
