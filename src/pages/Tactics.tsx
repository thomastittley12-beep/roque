import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Lightbulb, Play } from 'lucide-react';
import { PuzzleBoard, type PuzzleBoardHandle } from '../components/PuzzleBoard';
import { Button, Coach, Empty, Page } from '../components/ui';
import { LESSONS, type Lesson } from '../data/lessons';
import { useRows } from '../lib/hooks';
import { explainSolution } from '../lib/puzzles/explain';
import { byThemes } from '../lib/puzzles/load';
import type { Puzzle } from '../lib/puzzles/puzzle';
import { THEMES } from '../lib/puzzles/themes';
import { go } from '../lib/router';
import { play } from '../lib/sound';
import { useApp } from '../lib/state';

export function Tactics({ theme }: { theme?: string }) {
  const lesson = LESSONS.find((l) => l.theme === theme);
  return lesson ? <LessonPage lesson={lesson} /> : <Lessons />;
}

function Lessons() {
  const attempts = useRows('attempts');
  const rate = (t: string) => {
    const mine = (attempts ?? []).filter((a) => a.themes.includes(t)).slice(-60);
    return mine.length >= 3 ? `${Math.round((mine.filter((a) => a.ok).length / mine.length) * 100)} %` : undefined;
  };
  return (
    <Page title="Tactique" parent="/entrainer">
      {(['Les bases', 'Les mats', 'Pour aller plus loin'] as const).map((g) => (
        <div key={g} className="stack">
          <div className="sect"><h2>{g}</h2>{g === 'Les bases' && <small>Ton taux de réussite</small>}</div>
          <div className="list">
            {LESSONS.filter((l) => l.group === g).map((l) => (
              <button key={l.theme} type="button" className="row" onClick={() => go(`/entrainer/tactique/${l.theme}`)}>
                <span className="row-main"><b>{THEMES[l.theme].label}</b><small>{THEMES[l.theme].what}</small></span>
                <span className="row-end">{rate(l.theme) ?? '–'}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </Page>
  );
}

function LessonPage({ lesson: l }: { lesson: Lesson }) {
  const rating = useApp((s) => s.profile.puzzle.rating);
  const [ex, setEx] = useState<Puzzle | null>();
  const [state, setState] = useState<'joue' | 'juste' | 'rate' | 'montre'>('joue');
  const board = useRef<PuzzleBoardHandle>(null);
  useEffect(() => {
    // L'exemple : court et facile, pour voir l'idée toute nue.
    byThemes([l.theme], 0, 1500, new Set()).then((ps) => setEx(ps.filter((p) => p.moves.length <= 4).sort((a, b) => a.rating - b.rating)[Math.floor(Math.random() * 5)] ?? ps[0] ?? null), () => setEx(null));
  }, [l.theme]);
  const text = useMemo(() => (ex ? explainSolution(ex) : ''), [ex]);
  const next = LESSONS[LESSONS.indexOf(l) + 1];
  return (
    <Page title={THEMES[l.theme].label} parent="/entrainer/tactique" className="lesson">
      <p className="lead">{l.idea}</p>
      <section className="card"><h3>Comment la repérer</h3><p>{l.spot}</p></section>
      <section className="card"><h3>Le bon réflexe</h3><p>{l.tip}</p></section>
      {ex === null ? <Empty mood="inquiet" title="L’exemple ne se charge pas">Vérifie ta connexion et reviens.</Empty> : ex && (
        <div className="example">
          <Coach compact mood={state === 'juste' ? 'fier' : state === 'rate' ? 'inquiet' : 'content'} badge={state === 'juste' ? 'Exactement !' : state === 'rate' ? 'Pas ce coup-là' : 'À toi d’essayer'}>
            {state === 'juste' || state === 'montre' ? text : state === 'rate' ? 'Relis l’idée au-dessus, puis réessaie.' : 'Trouve l’idée dans cette position.'}
          </Coach>
          <PuzzleBoard ref={board} puzzle={ex} onDone={(ok) => { setState(ok ? 'juste' : 'rate'); play(ok ? 'bon' : 'rate'); }} />
          {state !== 'juste' && state !== 'montre' && (
            <div className="btns">
              {state === 'rate' ? <Button onClick={() => { setState('joue'); board.current?.retry(); }}>Réessayer</Button> : <Button icon={<Lightbulb size={19} />} onClick={() => board.current?.hint(1)}>Indice</Button>}
              <Button icon={<Eye size={19} />} onClick={() => { setState('montre'); board.current?.solve(); }}>Montre-moi</Button>
            </div>
          )}
        </div>
      )}
      <Button kind="go" big wide icon={<Play size={21} />} onClick={() => go(`/puzzles/perso?themes=${l.theme}&min=${Math.round(rating - 300)}&max=${Math.round(rating + 150)}`)}>S’entraîner</Button>
      {next && <Button kind="ghost" wide onClick={() => go(`/entrainer/tactique/${next.theme}`, true)}>Idée suivante : {THEMES[next.theme].label.toLowerCase()}</Button>}
    </Page>
  );
}
