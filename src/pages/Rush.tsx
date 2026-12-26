import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eye, RotateCcw, X } from 'lucide-react';
import { BotFace } from '../components/BotFace';
import { PuzzleBoard } from '../components/PuzzleBoard';
import { Button, Coach, Empty, Header, Segmented } from '../components/ui';
import type { Color } from '../lib/chess/core';
import { BOTS } from '../lib/coach/bots';
import type { RunMode } from '../lib/db/types';
import { dec } from '../lib/format';
import { useInterval, useWakeLock } from '../lib/hooks';
import { simulate, type Rival } from '../lib/puzzles/battle';
import { rushPack } from '../lib/puzzles/load';
import type { Puzzle } from '../lib/puzzles/puzzle';
import { setQueue } from '../lib/puzzles/queue';
import { recordRun, type Tried } from '../lib/puzzles/record';
import { back, go } from '../lib/router';
import { play } from '../lib/sound';
import { useApp } from '../lib/state';

const TIME: Partial<Record<RunMode, number>> = { rush3: 180, rush5: 300, battle: 180 };
const NAMES: Partial<Record<RunMode, string>> = { rush3: '3 minutes', rush5: '5 minutes', survie: 'Survie', battle: 'Duel' };

export function Rush({ mode: raw }: { mode?: string }) {
  const mode = (raw && Object.hasOwn(NAMES, raw) ? raw : 'rush3') as RunMode;
  const rating = useApp((s) => s.profile.puzzle.rating);
  const [stage, setStage] = useState<'pret' | 'joue' | 'fini'>('pret');
  const [pack, setPack] = useState<Puzzle[]>();
  const [error, setError] = useState<string>();
  const [i, setI] = useState(0);
  const [tried, setTried] = useState<Tried[]>([]);
  const [side, setSide] = useState<Color>('white');
  const [end, setEnd] = useState(0);
  const [now, setNow] = useState(0);
  const [gap, setGap] = useState(0);
  const [rival, setRival] = useState<Rival>();
  const [summary, setSummary] = useState<{ best: number; record: boolean }>();
  const closed = useRef(false);
  useWakeLock(stage === 'joue');

  const load = () => { setPack(undefined); setError(undefined); rushPack().then(setPack, (e) => setError(e.message)); };
  useEffect(load, []);

  const score = tried.filter((t) => t.ok).length;
  const strikes = tried.length - score;
  const total = TIME[mode];
  const left = total === undefined ? undefined : Math.max(0, end - now);
  const elapsed = total === undefined ? 0 : total - (left ?? 0) / 1000;
  const foe = useMemo(() => {
    if (!rival) return undefined;
    const past = rival.events.filter((e) => e.at <= elapsed);
    return { score: past.filter((e) => e.ok).length, strikes: past.filter((e) => !e.ok).length };
  }, [rival, Math.floor(elapsed * 4)]);

  const begin = () => {
    if (!pack) return;
    if (mode === 'battle') {
      const elo = Math.round(rating + gap);
      const bot = BOTS.slice(0, -1).reduce((a, b) => (Math.abs(b.elo - elo) < Math.abs(a.elo - elo) ? b : a));
      setRival(simulate(pack, elo, bot, TIME.battle!));
    }
    closed.current = false;
    setI(0); setTried([]); setSummary(undefined);
    const t = Date.now();
    setNow(t); setEnd(t + (total ?? 0) * 1000);
    setStage('joue');
  };
  const stop = async (list: Tried[]) => {
    if (closed.current) return;
    closed.current = true;
    setStage('fini');
    play('fini');
    const s = list.filter((t) => t.ok).length;
    setSummary(await recordRun(mode, s, list, rival ? { rival: rival.bot.id, rivalScore: rival.events.filter((e) => e.ok).length } : {}));
  };
  useInterval(() => {
    const t = Date.now();
    setNow(t);
    if (total !== undefined && t >= end) void stop(tried);
  }, stage === 'joue' && total !== undefined ? 200 : null);

  const onDone = (ok: boolean, ms: number) => {
    if (closed.current || !pack) return;
    const list = [...tried, { puzzle: pack[i], ok, ms }];
    setTried(list);
    if (!ok) play('rate');
    if (list.filter((t) => !t.ok).length >= 3 || i + 1 >= pack.length) { void stop(list); return; }
    setI(i + 1);
  };

  const clock = left === undefined ? undefined : `${Math.floor(Math.ceil(left / 1000) / 60)}:${String(Math.ceil(left / 1000) % 60).padStart(2, '0')}`;
  const failed = tried.filter((t) => !t.ok).map((t) => t.puzzle);

  if (error) return <div className="page"><Header title={NAMES[mode]} parent="/puzzles" /><Empty mood="inquiet" title="Les problèmes ne se chargent pas" action={<Button kind="go" onClick={load}>Réessayer</Button>}>{error}</Empty></div>;
  if (stage === 'pret') {
    return (
      <div className="page"><Header title={NAMES[mode]} parent="/puzzles" />
        <main className="content">
          <Coach mood="content" badge={mode === 'battle' ? 'Duel de problèmes' : mode === 'survie' ? 'Sans limite de temps' : `${total! / 60} minutes au compteur`}>
            {mode === 'battle' ? 'Même parcours pour vous deux. Le plus de réussites en trois minutes gagne. Trois erreurs éliminent.' : 'Les problèmes deviennent de plus en plus durs. À la troisième erreur, c’est fini.'}
          </Coach>
          {mode === 'battle' && <Segmented label="Force de l'adversaire" value={gap} onChange={setGap} options={[{ value: -250, label: 'Plus faible' }, { value: 0, label: 'Égal' }, { value: 250, label: 'Plus fort' }]} />}
          <Button kind="go" big wide disabled={!pack} onClick={begin}>{pack ? 'C’est parti' : 'Chargement…'}</Button>
        </main>
      </div>
    );
  }
  if (stage === 'fini') {
    const foeScore = rival?.events.filter((e) => e.ok).length ?? 0;
    const won = rival ? score > foeScore : summary?.record;
    return (
      <div className="page"><Header title={NAMES[mode]} parent="/puzzles" />
        <main className="content">
          <Coach mood={won ? 'fier' : 'content'} badge={rival ? (score > foeScore ? 'Tu gagnes le duel !' : score === foeScore ? 'Égalité !' : `${rival.bot.name} l’emporte`) : summary?.record ? 'Nouveau record !' : 'Terminé !'}>
            {failed.length ? 'Revois les ratés pendant qu’ils sont frais : c’est là que tu progresses le plus.' : 'Aucune erreur. Impressionnant !'}
          </Coach>
          <div className="score">
            <div><b className="huge num">{score}</b><small>toi</small></div>
            {rival && <><span>à</span><div><b className="huge num">{foeScore}</b><small>{rival.bot.name}</small></div></>}
            {!rival && <div><b className="huge num dim">{summary?.best ?? '–'}</b><small>record</small></div>}
          </div>
          {score > 0 && <div className="trio tiles">
            <div className="card"><small>Meilleure série</small><b className="big num">{longest(tried)}</b></div>
            <div className="card"><small>Le plus dur</small><b className="big num">{Math.max(...tried.filter((t) => t.ok).map((t) => t.puzzle.rating))}</b></div>
            <div className="card"><small>Par problème</small><b className="big num">{dec(tried.reduce((s, t) => s + t.ms, 0) / tried.length / 1000)} s</b></div>
          </div>}
          <Button kind="go" big wide icon={<RotateCcw size={21} />} onClick={() => { load(); setStage('pret'); }}>Rejouer</Button>
          {failed.length > 0 && <Button wide icon={<Eye size={20} />} onClick={() => { setQueue(failed); go('/puzzles/revoir'); }}>Revoir {failed.length > 1 ? `les ${failed.length} ratés` : 'le raté'}</Button>}
        </main>
      </div>
    );
  }
  return (
    <div className="page">
      <Header title={side === 'white' ? 'Trait aux blancs' : 'Trait aux noirs'} onBack={() => (tried.length ? void stop(tried) : back('/puzzles'))} />
      <div className="stage rush">
        <div className="stage-main">
          <div className="race">
            <div className="me"><b className="huge num">{score}</b><Strikes n={strikes} /></div>
            <div className={`big-clock num ${left !== undefined && left < 15000 ? 'low' : ''}`}>{clock ?? '∞'}</div>
            {rival && foe ? <div className="foe"><Strikes n={foe.strikes} /><b className="huge num">{foe.score}</b><BotFace bot={rival.bot} size={44} /></div> : <div className="foe"><small>Problème {i + 1}</small></div>}
          </div>
          {pack && <PuzzleBoard key={i} puzzle={pack[i]} fast onReady={setSide} onDone={onDone} />}
        </div>
        <Trail tried={tried} />
      </div>
    </div>
  );
}

/** Tout le parcours, avec le niveau de chaque problème. */
const Trail = ({ tried }: { tried: Tried[] }) => (
  <div className="trail run">{tried.slice(-24).map((t, i) => <span key={i}><i className={t.ok ? 'ok' : 'no'}>{t.ok ? <Check size={15} strokeWidth={3} /> : <X size={15} strokeWidth={3} />}</i><small className="num">{t.puzzle.rating}</small></span>)}</div>
);
const longest = (list: Tried[]) => list.reduce((s, t) => { const run = t.ok ? s.run + 1 : 0; return { run, best: Math.max(s.best, run) }; }, { run: 0, best: 0 }).best;
const Strikes = ({ n }: { n: number }) => <span className="strikes" aria-label={`${n} erreur${n > 1 ? 's' : ''} sur 3`}>{[0, 1, 2].map((k) => <X key={k} size={18} strokeWidth={4} className={k < n ? 'on' : ''} />)}</span>;
