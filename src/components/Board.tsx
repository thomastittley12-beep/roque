import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { chessgroundDests } from 'chessops/compat';
import { legalMove, posFromFen, uciOf, type Color } from '../lib/chess/core';
import type { Cls } from '../lib/review/classes';
import { useApp } from '../lib/state';
import { clsSvg } from './clsIcon';
import { bendKnightArrows } from './knightArrow';

export type Brush = 'bon' | 'idee' | 'menace' | 'doute';
export interface Arrow { from: string; to?: string; brush: Brush; width?: number }
export interface BoardProps {
  fen: string;
  side?: Color;
  /** Dernier coup, en UCI. */
  last?: string;
  /** Camp que l'on peut jouer. */
  play?: Color | 'both' | null;
  onMove?: (uci: string) => void;
  arrows?: Arrow[];
  mark?: { square: string; cls: Cls };
  tint?: Record<string, string>;
  /** Change pour remettre les pièces en place. */
  rev?: number;
  /** Mode « touche une case ». */
  onSquare?: (square: string) => void;
  coords?: boolean;
  label?: string;
  /** Permet de préparer un coup pendant le tour de l'adversaire. */
  premove?: boolean;
}

const brush = (key: string, color: string, lineWidth = 11) => ({ key, color, opacity: 1, lineWidth });
const BRUSHES = {
  green: brush('g', '#4a9156'), red: brush('r', '#d93a35'), blue: brush('b', '#3f7fc4'), yellow: brush('y', '#e8a531'),
  bon: brush('bon', '#4a9156'), idee: brush('idee', '#3f7fc4', 9), menace: brush('men', '#d93a35'), doute: brush('dou', '#e8a531'),
};

export function Board(p: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api>(undefined);
  const cur = useRef(p);
  cur.current = p;
  const side = p.side ?? 'white';
  const coordsOn = useApp((s) => s.profile.settings.coords);
  const coords = p.coords ?? coordsOn;
  const [promo, setPromo] = useState<{ from: string; to: string; color: Color }>();
  // L'échiquier vide du jeu de vision n'est pas une position légale.
  const pos = useMemo(() => { try { return posFromFen(p.fen); } catch { return undefined; } }, [p.fen]);

  const base = (): Config => ({
    fen: p.fen,
    orientation: side,
    turnColor: pos?.turn ?? 'white',
    check: pos?.isCheck() ? pos.turn : false,
    lastMove: p.last ? ([p.last.slice(0, 2), p.last.slice(2, 4)] as Key[]) : undefined,
    coordinates: coords,
    movable: {
      free: false,
      color: p.play ?? undefined,
      dests: p.play && pos ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map(),
      showDests: true,
    },
  });

  const handle = (from: string, to: string) => {
    const now = cur.current;
    const before = posFromFen(now.fen);
    const role = before.board.getRole((from.charCodeAt(1) - 49) * 8 + from.charCodeAt(0) - 97);
    if (role === 'pawn' && (to[1] === '8' || to[1] === '1')) { setPromo({ from, to, color: before.turn }); return; }
    send(from + to);
  };
  const send = (uci: string) => {
    const now = cur.current;
    const before = posFromFen(now.fen);
    const m = legalMove(before, uci);
    if (m) now.onMove?.(uciOf(before, m));
    // Si le coup n'a pas été retenu, les pièces reviennent à leur place.
    setTimeout(() => { if (cur.current.fen === now.fen) api.current?.set(baseRef.current()); }, 60);
  };
  const baseRef = useRef(base);
  baseRef.current = base;

  useEffect(() => {
    const a = Chessground(el.current!, {
      ...base(),
      animation: { enabled: true, duration: 190 },
      premovable: { enabled: !!p.premove },
      draggable: { showGhost: true, distance: 4 },
      highlight: { lastMove: true, check: true },
      disableContextMenu: true,
      blockTouchScroll: true,
      // Sans aimantation : une flèche peut relier n'importe quelles cases, pas seulement un coup possible.
      drawable: { enabled: true, brushes: BRUSHES, eraseOnClick: true, defaultSnapToValidMove: false },
      events: { select: (k) => cur.current.onSquare?.(k) },
    });
    a.state.movable.events.after = handle;
    api.current = a;
    // Chessground garde la position de l'échiquier en mémoire : on la relit à chaque toucher, au cas où la page a bougé.
    const box = el.current!;
    const unbend = bendKnightArrows(box);
    const fresh = () => a.state.dom.bounds.clear();
    box.addEventListener('touchstart', fresh, { capture: true, passive: true });
    box.addEventListener('mousedown', fresh, { capture: true });
    return () => { unbend(); box.removeEventListener('touchstart', fresh, { capture: true }); box.removeEventListener('mousedown', fresh, { capture: true }); a.destroy(); api.current = undefined; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPromo(undefined);
    api.current?.set({ ...base(), premovable: { enabled: !!p.premove } });
    // Coup préparé : il part dès que c'est mon tour, s'il est encore permis.
    if (p.premove && p.play && pos?.turn === p.play) setTimeout(() => api.current?.playPremove());
    else if (!p.premove) api.current?.cancelPremove();
  }, [p.fen, side, p.last, p.play, p.rev, coords, p.premove]);

  const shapesKey = JSON.stringify([p.arrows, p.mark, side]);
  useEffect(() => {
    const shapes: DrawShape[] = (p.arrows ?? []).map((a) => ({
      orig: a.from as Key, dest: a.to as Key | undefined, brush: a.brush, modifiers: a.width ? { lineWidth: a.width } : undefined,
    }));
    if (p.mark) {
      const right = side === 'white' ? 'h' : 'a';
      const top = side === 'white' ? '8' : '1';
      const x = p.mark.square[0] === right ? 53 : 66;
      const y = p.mark.square[1] === top ? 1 : -15;
      shapes.push({ orig: p.mark.square as Key, customSvg: { html: `<svg x="${x}" y="${y}" width="48" height="48" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#fff" fill-opacity=".9"/>${clsSvg(p.mark.cls)}</svg>` } });
    }
    api.current?.setAutoShapes(shapes);
  }, [shapesKey]);

  const tintKey = JSON.stringify(p.tint);
  useEffect(() => {
    api.current?.set({ highlight: { custom: new Map(Object.entries(p.tint ?? {})) as Map<Key, string> } });
  }, [tintKey]);

  return (
    <div className="board" role="group" aria-label={p.label ?? 'Échiquier'} data-fen={p.fen}>
      <div className="cg-wrap" ref={el} />
      {promo && (
        <PromoPicker
          {...promo} side={side}
          onPick={(r) => { setPromo(undefined); send(promo.from + promo.to + r); }}
          onCancel={() => { setPromo(undefined); api.current?.set(base()); }}
        />
      )}
    </div>
  );
}

const PROMOS = [['q', 'queen', 'Dame'], ['n', 'knight', 'Cavalier'], ['r', 'rook', 'Tour'], ['b', 'bishop', 'Fou']] as const;
function PromoPicker({ to, color, side, onPick, onCancel }: { to: string; color: Color; side: Color; onPick: (r: string) => void; onCancel: () => void }) {
  const file = to.charCodeAt(0) - 97;
  const left = (side === 'white' ? file : 7 - file) * 12.5;
  const top = (to[1] === '8') === (side === 'white');
  return (
    <div className="promo" onClick={onCancel}>
      <div className="promo-col cg-wrap" style={{ left: `${left}%`, [top ? 'top' : 'bottom']: 0, flexDirection: top ? 'column' : 'column-reverse' }}>
        {PROMOS.map(([k, role, name]) => (
          <button key={k} aria-label={name} onClick={(e) => { e.stopPropagation(); onPick(k); }}>{createElement('piece', { className: `${role} ${color}` })}</button>
        ))}
      </div>
    </div>
  );
}

/** Pièce seule, dans le jeu choisi. */
export function Piece({ role, color, size = 28 }: { role: string; color: Color; size?: number }) {
  return <span className="cg-wrap piece" style={{ width: size, height: size }} aria-hidden="true">{createElement('piece', { className: `${role} ${color}` })}</span>;
}

/** Échiquier miniature, sans interaction. */
export function MiniBoard({ fen, side = 'white', last }: { fen: string; side?: Color; last?: string }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const a = Chessground(el.current!, {
      fen, orientation: side, viewOnly: true, coordinates: false, animation: { enabled: false }, drawable: { enabled: false, visible: false },
      lastMove: last ? ([last.slice(0, 2), last.slice(2, 4)] as Key[]) : undefined,
    });
    return () => a.destroy();
  }, [fen, side, last]);
  return <div className="board mini" aria-hidden="true"><div className="cg-wrap" ref={el} /></div>;
}
