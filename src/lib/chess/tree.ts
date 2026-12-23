import { buildPgn, moveNumber, playUci, posFromFen, plyColor, type Ply } from './core';

/** Arbre de coups : le premier enfant est la suite principale, les autres des variantes. */
export interface Node { id: number; fen: string; ply?: Ply; parent?: Node; kids: Node[]; depth: number }

let nextId = 1;
export const rootOf = (fen: string): Node => ({ id: nextId++, fen, kids: [], depth: 0 });

export function addMove(at: Node, uci: string): Node | undefined {
  const r = playUci(posFromFen(at.fen), uci);
  if (!r) return undefined;
  const known = at.kids.find((k) => k.ply!.uci === r.ply.uci);
  if (known) return known;
  const n: Node = { id: nextId++, fen: r.ply.fen, ply: r.ply, parent: at, kids: [], depth: at.depth + 1 };
  at.kids.push(n);
  return n;
}
export function addLine(at: Node, ucis: string[]): Node {
  let n = at;
  for (const u of ucis) { const k = addMove(n, u); if (!k) break; n = k; }
  return n;
}
export function pathOf(n: Node): Node[] {
  const out: Node[] = [];
  for (let x: Node | undefined = n; x?.ply; x = x.parent) out.unshift(x);
  return out;
}
export const endOf = (n: Node): Node => { let x = n; while (x.kids[0]) x = x.kids[0]; return x; };
/** Supprime un coup et sa suite, et rend la position d'avant. */
export function cut(n: Node): Node {
  if (!n.parent) return n;
  n.parent.kids = n.parent.kids.filter((k) => k !== n);
  return n.parent;
}
/** Fait passer une variante en suite principale, à chaque embranchement. */
export function promote(n: Node): void {
  for (let x = n; x.parent; x = x.parent) x.parent.kids = [x, ...x.parent.kids.filter((k) => k !== x)];
}
export const toPgn = (root: Node, at: Node): string => buildPgn({ Event: 'Analyse', Site: 'Roque', Result: '*' }, pathOf(endOf(at)).map((n) => n.ply!), root.fen);

export type Token = { t: 'move'; node: Node; no?: string } | { t: 'open' } | { t: 'close' };
/** L'arbre à plat, dans l'ordre de lecture d'un livre d'échecs. */
export function tokens(root: Node): Token[] {
  const out: Token[] = [];
  const walk = (n: Node, restart: boolean) => {
    let from = n;
    let fresh = restart;
    while (from.kids.length) {
      const [main, ...vars] = from.kids;
      const emit = (k: Node, first: boolean) => {
        const i = k.depth - 1;
        out.push({ t: 'move', node: k, no: first || plyColor(root.fen, i) === 'white' ? moveNumber(root.fen, i) : undefined });
      };
      emit(main, fresh);
      for (const v of vars) { out.push({ t: 'open' }); emit(v, true); walk(v, false); out.push({ t: 'close' }); }
      fresh = vars.length > 0;
      from = main;
    }
  };
  walk(root, true);
  return out;
}
