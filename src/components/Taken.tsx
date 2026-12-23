import { posFromFen, other, type Color, type Role } from '../lib/chess/core';
import { balance, counts } from '../lib/chess/tactics';
import { Piece } from './Board';

const FULL: Record<string, number> = { pawn: 8, knight: 2, bishop: 2, rook: 2, queen: 1 };
/** Pièces capturées par un camp, et son avance matérielle. */
export function Taken({ fen, by }: { fen: string; by: Color }) {
  const b = posFromFen(fen).board;
  const c = counts(b, other(by));
  const lead = Math.round(balance(b, by));
  const list = (['pawn', 'knight', 'bishop', 'rook', 'queen'] as Role[]).flatMap((r) => Array.from({ length: Math.max(0, FULL[r] - c[r]) }, () => r));
  return <>{list.map((r, i) => <Piece key={i} role={r} color={other(by)} size={19} />)}{lead > 0 && <em>+{lead}</em>}</>;
}
