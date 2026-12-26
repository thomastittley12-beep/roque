import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, Lightbulb, RotateCcw, Search, Swords, X } from 'lucide-react';
import { PuzzleBoard, type PuzzleBoardHandle } from '../components/PuzzleBoard';
import { Spar, type SparStart } from '../components/Spar';
import { Button, Coach, Empty, Header, IconButton } from '../components/ui';
import type { Color } from '../lib/chess/core';
import { put, get } from '../lib/db/local';
import type { AttemptRow } from '../lib/db/types';
import { useInterval } from '../lib/hooks';
import { explainMiss, explainSolution } from '../lib/puzzles/explain';
import { byThemes, dailyPuzzle, dayNumber, nearRating } from '../lib/puzzles/load';
import type { Puzzle, Solving } from '../lib/puzzles/puzzle';
import { expectedMove, start, userMoves } from '../lib/puzzles/puzzle';
import { getQueue } from '../lib/puzzles/queue';
import { recordPlain, recordRated, seenPuzzles } from '../lib/puzzles/record';
import { THEMES, mainThemes, themeLabel } from '../lib/puzzles/themes';
import { go, listOf } from '../lib/router';
import { play } from '../lib/sound';
import { useApp } from '../lib/state';

type Phase = { k: 'joue' } | { k: 'juste'; delta?: number; bonus?: number } | { k: 'rate'; delta?: number; why?: string } | { k: 'montre' };
const TITLES: Record<string, string> = { classe: 'Problèmes classés', jour: 'Problème du jour', perso: 'À la carte', revoir: 'À revoir' };

export function PuzzleSolve({ mode, query }: { mode: string; query: URLSearchParams }) {
  const title = Object.hasOwn(TITLES, mode) ? TITLES[mode] : 'Problème';
  const rating = useApp((s) => Math.round(s.profile.puzzle.rating));
  const [puzzle, setPuzzle] = useState<Puzzle>();
  const [error, setError] = useState<string>();
  const [phase, setPhase] = useState<Phase>({ k: 'joue' });
  const [side, setSide] = useState<Color>('white');
  const [hint, setHint] = useState<0 | 1 | 2>(0);
  const [trail, setTrail] = useState<boolean[]>([]);
  const [t0, setT0] = useState(Date.now());
  const [, tick] = useState(0);
  const board = useRef<PuzzleBoardHandle>(null);
  const list = useRef<Puzzle[]>(undefined);
  const at = useRef(0);
  const scored = useRef(false);
  const miss = useRef<AbortController>(undefined);
  const [spar, setSpar] = useState<SparStart & { shown: boolean }>();
  const wrong = useRef<SparStart>(undefined);

  const load = useCallback(async () => {
    setError(undefined); setPhase({ k: 'joue' }); setHint(0); scored.current = false; wrong.current = undefined;
    miss.current?.abort();
    try {
      const seen = await seenPuzzles();
      let p: Puzzle | undefined;
      if (mode === 'jour') p = await dailyPuzzle(useApp.getState().profile.puzzle.rating);
      else if (mode === 'classe') p = await nearRating(useApp.getState().profile.puzzle.rating, seen);
      else {
        list.current ??= mode === 'revoir' ? getQueue() : await byThemes(listOf(query, 'themes'), Number(query.get('min') ?? 0), Number(query.get('max') ?? 9999), seen);
        p = list.current[at.current++];
        if (!p) { setError(at.current > 1 ? 'fini' : mode === 'revoir' ? 'fini' : 'vide'); setPuzzle(undefined); return; }
      }
      setPuzzle(p);
      setT0(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [mode, query.toString()]);
  useEffect(() => { void load(); return () => miss.current?.abort(); }, [load]);
  useInterval(() => tick((n) => n + 1), phase.k === 'joue' && mode === 'classe' ? 1000 : null);

  const onDone = async (ok: boolean, ms: number) => {
    if (!puzzle) return;
    if (ok) play('bon');
    // Seul le premier essai compte ; un indice retire l'enjeu.
    const first = !scored.current;
    scored.current = true;
    let delta: number | undefined;
    let bonus: number | undefined;
    if (first) {
      setTrail((t) => [...t, ok && !hint]);
      if (mode === 'classe' && (!hint || !ok)) ({ delta, bonus } = await recordRated(puzzle, ok, ms));
      else if (mode === 'jour') await recordDaily(puzzle, ok && !hint, ms);
      else if (mode !== 'revoir') await recordPlain(puzzle, 'perso', ok && !hint, ms);
    }
    setPhase(ok ? { k: 'juste', delta, bonus } : { k: 'rate', delta });
  };
  const onMove = (ok: boolean, uci: string, before: Solving) => {
    setHint(0);
    if (ok) return;
    const at = before.plies.at(-1)!;
    wrong.current = { fen: at.fen, me: before.me, last: at.uci, mine: uci, best: expectedMove(before) };
    // L'explication d'un essai précédent ne doit pas s'afficher sur celui-ci.
    miss.current?.abort();
    const c = new AbortController();
    miss.current = c;
    void explainMiss(before, uci, c.signal).then((why) => { if (!c.signal.aborted) setPhase((p) => (p.k === 'rate' ? { ...p, why } : p)); }, () => undefined);
  };

  /** Là où tu t'es trompé, ou au début du problème s'il est réussi. */
  const startSpar = () => {
    if (!puzzle) return;
    const s = start(puzzle);
    setSpar({ ...(phase.k !== 'juste' && wrong.current ? wrong.current : { fen: s.plies[0].fen, me: s.me, last: s.plies[0].uci, best: puzzle.moves[1] }), shown: phase.k !== 'rate' });
  };
  const themes = puzzle ? mainThemes(puzzle.themes) : [];
  const secs = Math.floor((Date.now() - t0) / 1000);
  const who = side === 'white' ? 'Trait aux blancs' : 'Trait aux noirs';

  if (error) {
    const done = error === 'fini' || error === 'vide';
    return (
      <div className="page"><Header title={title} parent="/puzzles" />
        <Empty mood={error === 'fini' ? 'fier' : 'inquiet'} title={error === 'fini' ? 'Tu as tout fait !' : error === 'vide' ? 'Aucun problème à ce niveau' : 'Les problèmes ne se chargent pas'} action={<Button kind="go" onClick={() => (done ? go('/puzzles') : void load())}>{done ? 'Retour aux problèmes' : 'Réessayer'}</Button>}>
          {error === 'vide' ? 'Choisis un autre thème ou un autre niveau.' : done ? undefined : error}
        </Empty>
      </div>
    );
  }
  // Le problème reste monté dessous : on le retrouve tel quel.
  return (
    <>
    {spar && <Spar {...spar} onClose={() => setSpar(undefined)} />}
    <div className="page" hidden={!!spar}>
      <Header title={mode === 'classe' ? <span className="num">Classement {rating}</span> : title} parent="/puzzles" actions={mode === 'classe' && phase.k === 'joue' ? <span className="timer num">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span> : undefined} />
      <div className="stage">
        <div className="stage-main">
          <Coach compact mood={phase.k === 'juste' ? 'fier' : phase.k === 'rate' ? 'inquiet' : 'pensif'}
            badge={phase.k === 'juste' ? <><span className="ok">Juste !</span>{phase.delta !== undefined && <b className="delta up">+{phase.delta}</b>}</>
              : phase.k === 'rate' ? <><span className="no">Pas ce coup-là</span>{phase.delta !== undefined && <b className="delta down">{String(phase.delta).replace('-', '−')}</b>}</>
              : <span>{who}</span>}>
            {!puzzle ? '…' : phase.k === 'juste' || phase.k === 'montre' ? <>{explainSolution(puzzle)}{phase.k === 'juste' && !!phase.bonus && <small> Dont +{phase.bonus} pour la vitesse.</small>}</>
              : phase.k === 'rate' ? phase.why ?? 'Regarde encore, ou vois la solution.'
              : hint ? hintText(puzzle, hint) : `Trouve ${userMoves(puzzle) > 1 ? `les ${userMoves(puzzle)} meilleurs coups` : 'le meilleur coup'}.`}
          </Coach>
          {puzzle ? <PuzzleBoard key={puzzle.id + at.current} ref={board} puzzle={puzzle} onReady={setSide} onMove={onMove} onDone={onDone} /> : <div className="board" />}
        </div>
        <div className="stage-side">
          {trail.length > 0 && <div className="trail" aria-label={`${trail.filter(Boolean).length} réussis sur ${trail.length}`}>{trail.slice(-12).map((ok, i) => <i key={i} className={ok ? 'ok' : 'no'}>{ok ? <Check size={15} strokeWidth={3} /> : <X size={15} strokeWidth={3} />}</i>)}</div>}
          {puzzle && phase.k !== 'joue' && (
            <div className="facts">
              <small className="num">Niveau {puzzle.rating}</small>
              {themes.slice(0, 4).map((t) => <button key={t} type="button" className="tag" title={THEMES[t].what} onClick={() => go(`/puzzles/perso?themes=${t}&min=${rating - 200}&max=${rating + 200}`)}>{themeLabel(t)}</button>)}
            </div>
          )}
          <div className="bottom">
            {phase.k === 'joue' && <div className="btns"><Button icon={<Lightbulb size={19} />} disabled={hint === 2 || !puzzle} onClick={() => { const n = Math.min(2, hint + 1) as 1 | 2; setHint(n); board.current?.hint(n); }}>{hint === 1 ? 'Montrer le coup' : 'Indice'}</Button></div>}
            {phase.k === 'rate' && <div className="btns">
              <Button icon={<RotateCcw size={19} />} onClick={() => { setPhase({ k: 'joue' }); board.current?.retry(); }}>Réessayer</Button>
              <Button icon={<Eye size={19} />} onClick={() => { setPhase({ k: 'montre' }); board.current?.solve(); }}>Solution</Button>
              <IconButton label="Jouer la position" onClick={startSpar}><Swords size={22} /></IconButton>
            </div>}
            {(phase.k === 'juste' || phase.k === 'montre') && puzzle && <div className="btns">
              <IconButton label="Analyser" onClick={() => go(`/analyse?fen=${encodeURIComponent(puzzle.fen)}&coups=${puzzle.moves.join(',')}&cote=${side}`)}><Search size={22} /></IconButton>
              <IconButton label="Jouer la position" onClick={startSpar}><Swords size={22} /></IconButton>
              {mode === 'jour'
                ? <Button kind="go" big onClick={() => go('/puzzles/classe')}>Continuer avec les classés</Button>
                : <Button kind="go" big icon={<ArrowRight size={21} />} onClick={() => void load()}>Suivant</Button>}
            </div>}
          </div>
        </div>
      </div>
    </div>
    </>
  );
}

function hintText(p: Puzzle, level: 1 | 2): string {
  if (level === 2) return 'Voici le coup. Essaie de comprendre pourquoi il marche.';
  const t = mainThemes(p.themes)[0];
  return t ? THEMES[t].what : 'La pièce en bleu fait tout le travail.';
}

async function recordDaily(p: Puzzle, ok: boolean, ms: number) {
  const id = `jour-${dayNumber()}`;
  if (await get('attempts', id)) return;
  const row: Omit<AttemptRow, 'updatedAt' | 'dirty'> = {
    id, puzzleId: p.id, mode: 'jour', ok, ms: Math.round(ms), puzzleRating: p.rating, delta: 0, ratingAfter: Math.round(useApp.getState().profile.puzzle.rating), themes: p.themes, at: Date.now(),
  };
  await put('attempts', row);
}
