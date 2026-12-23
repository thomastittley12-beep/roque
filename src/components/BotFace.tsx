import type { Bot } from '../lib/coach/bots';
import { SHAPES } from './shapes';

/** Chaque adversaire est une pièce : celle qui lui ressemble. */
const LOOK: Record<string, { role: string; eyes: [number, number, number]; brow?: number }> = {
  'ti-poil': { role: 'pawn', eyes: [36, 29, 5] }, maude: { role: 'pawn', eyes: [36, 29, 5], brow: -1 }, gustave: { role: 'queen', eyes: [36, 40, 6] },
  rosalie: { role: 'pawn', eyes: [36, 29, 5], brow: 1 }, emile: { role: 'knight', eyes: [35, 27, 5] }, oceane: { role: 'bishop', eyes: [36, 36, 5.5], brow: -1 },
  fernand: { role: 'rook', eyes: [36, 43, 6.5], brow: 1 }, beatrice: { role: 'rook', eyes: [36, 43, 6.5] }, victor: { role: 'knight', eyes: [35, 27, 5], brow: -1 },
  simone: { role: 'queen', eyes: [36, 40, 6], brow: 1 }, stockfish: { role: 'king', eyes: [36, 42, 6.5] },
};

export function BotFace({ bot, size = 56 }: { bot: Bot; size?: number }) {
  const l = LOOK[bot.id] ?? LOOK['ti-poil'];
  const h = bot.hue;
  const sat = bot.engine ? 4 : 48;
  const fill: Record<string, string> = { o: `hsl(${h} 35% 11%)`, l: `hsl(${h} ${sat}% 64%)`, m: `hsl(${h} ${sat}% 53%)`, d: `hsl(${h} ${sat}% 39%)` };
  const [x, y, gap] = l.eyes;
  const r = 3.7;
  return (
    <svg className="mascot" width={size} height={size} viewBox="4 2 64 68" aria-hidden="true">
      <g dangerouslySetInnerHTML={{ __html: SHAPES[l.role].replace(/\{(\w)\}/g, (_, c: string) => fill[c]) }} />
      {[-1, 1].map((k) => (
        <g key={k}>
          <ellipse cx={x + k * gap} cy={y} rx={r} ry={r * 1.12} fill={bot.engine ? '#9df0a8' : '#fffaf0'} />
          <circle cx={x + k * gap - k * 0.5} cy={y + 0.5} r={2.1} fill={fill.o} />
          {!bot.engine && <circle cx={x + k * gap - k * 0.5 + 0.8} cy={y - 0.3} r={0.75} fill="#fff" />}
          {l.brow !== undefined && <path d={`M${x + k * (gap - 3)} ${y - r - 1.6 - (l.brow < 0 ? -1.3 : 1)}L${x + k * (gap + 3)} ${y - r - 1.6 - (l.brow < 0 ? 1.4 : -0.6)}`} stroke={fill.o} strokeWidth="1.7" strokeLinecap="round" />}
        </g>
      ))}
    </svg>
  );
}
