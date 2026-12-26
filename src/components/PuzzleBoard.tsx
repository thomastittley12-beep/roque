import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Color } from '../lib/chess/core';
import type { Cls } from '../lib/review/classes';
import { expectedMove, fullLine, start, step, type Puzzle, type Solving } from '../lib/puzzles/puzzle';
import { moveSound, play } from '../lib/sound';
import { Board, type Arrow } from './Board';

export interface PuzzleBoardHandle {
  /** 1 : la pièce à jouer ; 2 : le coup. */
  hint(level: 1 | 2): void;
  /** Déroule la solution. */
  solve(): void;
  retry(): void;
  /** Revoit un coup de la ligne complète. */
  show(i: number): void;
}
export interface PuzzleBoardProps {
  puzzle: Puzzle;
  /** Enchaîne sans pause, pour les courses. */
  fast?: boolean;
  onReady?: (side: Color) => void;
  onMove?: (ok: boolean, uci: string, before: Solving) => void;
  onDone: (ok: boolean, ms: number) => void;
  arrows?: Arrow[];
}

/** Échiquier d'un problème : joue le premier coup adverse, vérifie les tiens et répond. */
export const PuzzleBoard = forwardRef<PuzzleBoardHandle, PuzzleBoardProps>(function PuzzleBoard({ puzzle, fast, onReady, onMove, onDone, arrows }, ref) {
  const [s, setS] = useState<Solving>(() => start(puzzle));
  const [view, setView] = useState<{ fen: string; last?: string; mark?: { square: string; cls: Cls } }>({ fen: puzzle.fen });
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState<0 | 1 | 2>(0);
  const t0 = useRef(0);
  const done = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (f: () => void, ms: number) => { timers.current.push(setTimeout(f, ms)); };
  const side = s.me;

  useEffect(() => {
    const init = start(puzzle);
    setS(init); setHint(0); setOpen(false); done.current = false;
    setView({ fen: puzzle.fen });
    onReady?.(init.me);
    later(() => {
      setView({ fen: init.plies[0].fen, last: init.plies[0].uci });
      play(moveSound(init.plies[0].san));
      setOpen(true);
      t0.current = performance.now();
    }, fast ? 160 : 500);
    return () => { timers.current.forEach(clearTimeout); timers.current = []; };
  }, [puzzle]);

  const finish = (ok: boolean) => { if (!done.current) { done.current = true; onDone(ok, performance.now() - t0.current); } };

  const onBoardMove = (uci: string) => {
    if (!open) return;
    const r = step(s, uci);
    if (!r) return;
    const square = uci.slice(2, 4);
    setHint(0);
    onMove?.(r.ok, uci, s);
    play(moveSound(r.mine.san));
    setView({ fen: r.mine.fen, last: r.mine.uci, mark: { square, cls: r.ok ? 'meilleur' : 'manque' } });
    if (!r.ok) {
      setOpen(false);
      if (!fast) play('rate');
      later(() => finish(false), fast ? 220 : 350);
      return;
    }
    setS(r.state);
    if (r.state.status === 'gagne') { setOpen(false); later(() => finish(true), fast ? 160 : 250); return; }
    setOpen(false);
    later(() => { setView({ fen: r.reply!.fen, last: r.reply!.uci }); play(moveSound(r.reply!.san)); setOpen(true); }, fast ? 220 : 480);
  };

  useImperativeHandle(ref, () => ({
    hint: (l) => setHint(l),
    retry: () => {
      // Chaque nouvel essai doit pouvoir annoncer son résultat.
      done.current = false;
      const p = s.plies.at(-1)!;
      setView({ fen: p.fen, last: p.uci }); setS({ ...s, status: 'joue' }); setHint(0); setOpen(true);
    },
    solve: () => {
      setOpen(false); setHint(0);
      timers.current.forEach(clearTimeout);
      const line = fullLine(puzzle);
      const from = s.plies.length;
      const p = s.plies.at(-1)!;
      setView({ fen: p.fen, last: p.uci });
      line.slice(from).forEach((m, i) => later(() => {
        play(moveSound(m.san));
        setView({ fen: m.fen, last: m.uci, mark: i % 2 === 0 ? { square: m.uci.slice(2, 4), cls: 'meilleur' } : undefined });
      }, 450 + i * 900));
    },
    show: (i) => {
      timers.current.forEach(clearTimeout);
      const line = fullLine(puzzle);
      const p = line[Math.max(0, Math.min(line.length - 1, i))];
      setOpen(false);
      setView({ fen: p.fen, last: p.uci });
    },
  }), [s, puzzle]);

  const want = open ? expectedMove(s) : undefined;
  const shapes: Arrow[] = [...(arrows ?? [])];
  if (hint === 2 && want) shapes.push({ from: want.slice(0, 2), to: want.slice(2, 4), brush: 'bon' });
  return (
    <Board
      fen={view.fen} last={view.last} mark={view.mark} side={side} play={open ? side : null} onMove={onBoardMove}
      tint={hint === 1 && want ? { [want.slice(0, 2)]: 'indice' } : undefined} arrows={shapes}
    />
  );
});
