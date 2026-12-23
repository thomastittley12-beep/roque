import type { Bot } from '../lib/coach/bots';
import { SHAPES } from './shapes';

/** Place et écart des yeux sur chaque pièce. */
const EYES: Record<string, [number, number, number]> = { pawn: [36, 29, 5], knight: [35, 27, 5], bishop: [36, 36, 5.5], rook: [36, 43, 6.5], queen: [36, 40, 6], king: [36, 42, 6.5] };

interface Look { role: string; hue: number; brow?: number; robot?: boolean }
function Face({ role, hue: h, brow, robot, size }: Look & { size: number }) {
  const sat = robot ? 4 : 48;
  const fill: Record<string, string> = { o: `hsl(${h} 35% 11%)`, l: `hsl(${h} ${sat}% 64%)`, m: `hsl(${h} ${sat}% 53%)`, d: `hsl(${h} ${sat}% 39%)` };
  const [x, y, gap] = EYES[role];
  const r = 3.7;
  return (
    <svg className="mascot" width={size} height={size} viewBox="4 2 64 68" aria-hidden="true">
      <g dangerouslySetInnerHTML={{ __html: SHAPES[role].replace(/\{(\w)\}/g, (_, c: string) => fill[c]) }} />
      {[-1, 1].map((k) => (
        <g key={k}>
          <ellipse cx={x + k * gap} cy={y} rx={r} ry={r * 1.12} fill={robot ? '#9df0a8' : '#fffaf0'} />
          <circle cx={x + k * gap - k * 0.5} cy={y + 0.5} r={2.1} fill={fill.o} />
          {!robot && <circle cx={x + k * gap - k * 0.5 + 0.8} cy={y - 0.3} r={0.75} fill="#fff" />}
          {brow !== undefined && <path d={`M${x + k * (gap - 3)} ${y - r - 1.6 - (brow < 0 ? -1.3 : 1)}L${x + k * (gap + 3)} ${y - r - 1.6 - (brow < 0 ? 1.4 : -0.6)}`} stroke={fill.o} strokeWidth="1.7" strokeLinecap="round" />}
        </g>
      ))}
    </svg>
  );
}

/** Chaque adversaire est une pièce : celle qui lui ressemble. */
const LOOK: Record<string, { role: string; brow?: number }> = {
  'ti-poil': { role: 'pawn' }, maude: { role: 'pawn', brow: -1 }, gustave: { role: 'queen' }, rosalie: { role: 'pawn', brow: 1 }, emile: { role: 'knight' },
  oceane: { role: 'bishop', brow: -1 }, fernand: { role: 'rook', brow: 1 }, beatrice: { role: 'rook' }, victor: { role: 'knight', brow: -1 }, simone: { role: 'queen', brow: 1 }, stockfish: { role: 'king' },
};
export function BotFace({ bot, size = 56 }: { bot: Bot; size?: number }) {
  return <Face {...(LOOK[bot.id] ?? LOOK['ti-poil'])} hue={bot.hue} robot={bot.engine} size={size} />;
}

const ROLES = Object.keys(EYES);
/** Un ami est une pièce lui aussi, toujours la même : elle est tirée de son pseudo. */
export function FriendFace({ name, size = 44, online }: { name: string; size?: number; online?: boolean }) {
  let h = 2166136261;
  for (const c of name.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  return (
    <span className="face">
      <Face role={ROLES[h % ROLES.length]} hue={((h >>> 8) % 24) * 15} brow={[undefined, 1, -1][(h >>> 16) % 3]} size={size} />
      {online !== undefined && <i className={online ? 'on' : ''} role="img" aria-label={online ? 'En ligne' : 'Hors ligne'} />}
    </span>
  );
}
