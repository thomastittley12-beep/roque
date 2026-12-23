import { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Board } from '../components/Board';
import { Button, Coach, Header, Progress, Segmented } from '../components/ui';
import type { Color } from '../lib/chess/core';
import { put } from '../lib/db/local';
import { useInterval, useRows } from '../lib/hooks';
import { play } from '../lib/sound';

type Mode = 'cases' | 'couleurs';
const SECONDS = 30;
const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
const FULL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const pick = (not?: string): string => { let s; do s = 'abcdefgh'[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8)); while (s === not); return s; };
const isLight = (sq: string) => (sq.charCodeAt(0) + Number(sq[1])) % 2 === 1;

export function Vision() {
  const runs = useRows('runs');
  const [mode, setMode] = useState<Mode>('cases');
  const [side, setSide] = useState<Color>('white');
  const [end, setEnd] = useState<number>();
  const [left, setLeft] = useState(SECONDS);
  const [target, setTarget] = useState(pick);
  const [score, setScore] = useState(0);
  const [miss, setMiss] = useState(0);
  const [flash, setFlash] = useState<Record<string, string>>();
  const [result, setResult] = useState<{ score: number; record: boolean }>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mine = (runs ?? []).filter((r) => r.mode === 'vision' && r.detail.jeu === mode);
  const best = Math.max(0, ...mine.map((r) => r.score));
  const on = end !== undefined;

  const start = () => { setScore(0); setMiss(0); setResult(undefined); setFlash(undefined); setTarget(pick()); setLeft(SECONDS); setEnd(Date.now() + SECONDS * 1000); };
  useInterval(() => {
    const l = (end! - Date.now()) / 1000;
    setLeft(Math.max(0, l));
    if (l > 0) return;
    setEnd(undefined); play('fini');
    setResult({ score, record: score > best });
    void put('runs', { id: crypto.randomUUID(), mode: 'vision', score, at: Date.now(), detail: { jeu: mode, cote: side, erreurs: miss } });
  }, on ? 100 : null);

  const answer = (ok: boolean, sq?: string) => {
    if (!on) return;
    play(ok ? 'coup' : 'rate');
    if (ok) { setScore(score + 1); setTarget(pick(target)); } else setMiss(miss + 1);
    if (sq) { setFlash({ [sq]: ok ? 'juste' : 'faux' }); clearTimeout(timer.current); timer.current = setTimeout(() => setFlash(undefined), 260); }
  };
  return (
    <div className="page">
      <Header title="Vision" parent="/entrainer" />
      <div className="stage vision">
        <div className="stage-main">
          {on ? (
            <div className="race">
              <div className="me"><b className="huge num">{score}</b></div>
              <div className="target">{target}</div>
              <div className="foe"><span className="big-clock num">{Math.ceil(left)}</span></div>
            </div>
          ) : (
            <Coach compact mood={result ? (result.record ? 'fier' : 'content') : 'content'} badge={result ? (result.record ? 'Nouveau record !' : `${result.score} en ${SECONDS} secondes`) : mode === 'cases' ? 'Trouve la case' : 'Claire ou foncée ?'}>
              {result ? (result.record ? `${result.score} bonnes réponses, bravo.` : `Ton record : ${best}. Encore une ?`) : mode === 'cases' ? 'Je te donne une case, tu la touches. Trente secondes.' : 'Je te donne une case, tu me dis sa couleur, sans la voir.'}
            </Coach>
          )}
          {on && <Progress value={left / SECONDS} label="Temps restant" />}
          <div className={mode === 'couleurs' && on ? 'blind' : undefined}><Board fen={mode === 'cases' && !on ? FULL : EMPTY} side={side} play={null} coords={false} tint={flash} onSquare={mode === 'cases' ? (sq) => answer(sq === target, sq) : undefined} /></div>
        </div>
        <div className="stage-side">
          <div className="bottom">
            {on ? mode === 'couleurs' && (
              <div className="btns"><Button big className="clair" onClick={() => answer(isLight(target), target)}>Claire</Button><Button big className="fonce" onClick={() => answer(!isLight(target), target)}>Foncée</Button></div>
            ) : (
              <>
                <Segmented label="Jeu" value={mode} onChange={(m) => { setMode(m); setResult(undefined); }} options={[{ value: 'cases', label: 'Cases' }, { value: 'couleurs', label: 'Couleurs' }]} />
                <Segmented label="Côté" value={side} onChange={setSide} options={[{ value: 'white', label: 'Côté blanc' }, { value: 'black', label: 'Côté noir' }]} />
                <Button kind="go" big wide icon={result && <RotateCcw size={21} />} onClick={start}>{result ? 'Rejouer' : 'Commencer'}</Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
