import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, ArrowUpDown, Lightbulb, Play, RotateCcw, Search, Star, Swords, Target, Undo2 } from 'lucide-react';
import { Board, type Arrow } from '../components/Board';
import { ClsIcon } from '../components/clsIcon';
import { EvalBar, EvalPill, Graph, Moves, PlayerBar, StepTools, Tool } from '../components/game';
import { Spar, type SparStart } from '../components/Spar';
import { Taken } from '../components/Taken';
import { Button, Coach, Empty, Header, IconButton, Page, Progress } from '../components/ui';
import { other, parseGame, playUci, plyColor, posFromFen, type Color, type ParsedGame, type Ply } from '../lib/chess/core';
import { explainMove, hintFor, withoutAnswer } from '../lib/chess/explain';
import { sanLine } from '../lib/chess/core';
import { showSan } from '../lib/chess/french';
import { put } from '../lib/db/local';
import type { GameRow } from '../lib/db/types';
import { stockfish } from '../lib/engine/stockfish';
import { useEngine, useRow, useRows } from '../lib/hooks';
import { contextFor, keyMoments, phaseStats, type Review } from '../lib/review/analyze';
import { CLASSES, ORDER, type Cls } from '../lib/review/classes';
import { classify, type PosEval } from '../lib/review/classify';
import { expected } from '../lib/review/score';
import { reviewGame } from '../lib/review/service';
import { story } from '../lib/review/story';
import { go } from '../lib/router';
import { moveSound, play } from '../lib/sound';
import { hush, say } from '../lib/speech';
import { settings, useApp } from '../lib/state';

export function ReviewPage({ id, view }: { id: string; view?: string }) {
  const { row: game, loaded } = useRow('games', id);
  const { row: rev, loaded: revLoaded } = useRow('reviews', id);
  const parsed = useMemo(() => { try { return game ? parseGame(game.pgn) : undefined; } catch { return undefined; } }, [game?.pgn]);
  if (!loaded || !revLoaded) return <div className="page" />;
  if (!game || !parsed) return <Page title="Partie" parent="/parties"><Empty mood="inquiet" title="Partie introuvable" action={<Button kind="go" onClick={() => go('/parties')}>Mes parties</Button>} /></Page>;
  if (!game.me) return <SideChoice game={game} />;
  if (!rev) return <Analyzing game={game} />;
  const g = { game, parsed, review: rev.review, me: game.me };
  return view === 'coups' ? <Walk {...g} /> : <Summary {...g} />;
}

interface Data { game: GameRow; parsed: ParsedGame; review: Review; me: Color }

function SideChoice({ game }: { game: GameRow }) {
  const pick = (me: Color) => void put('games', { ...game, me });
  return (
    <Page title={`${game.white} – ${game.black}`} parent="/parties">
      <Coach mood="content">Dans cette partie, tu étais qui ? Si ce n’est pas la tienne, choisis le côté à suivre.</Coach>
      <div className="btns">
        <Button big onClick={() => pick('white')}><i className="stone white" /> {game.white}</Button>
        <Button big onClick={() => pick('black')}><i className="stone black" /> {game.black}</Button>
      </div>
    </Page>
  );
}

const TIPS = [
  'Avant chaque coup, regarde les échecs, les prises et les menaces.',
  'Une pièce non défendue est une cible. Cherche-les, chez toi comme en face.',
  'Quand tu as l’avantage, échange les pièces, pas les pions.',
  'Une seule question change tout : que veut faire ton adversaire ?',
  'Roque tôt. Ton roi te remerciera plus tard.',
];
function Analyzing({ game }: { game: GameRow }) {
  const [p, setP] = useState(0);
  const [error, setError] = useState<string>();
  const [run, again] = useState(0);
  const tip = useMemo(() => TIPS[Math.floor(Math.random() * TIPS.length)], []);
  useEffect(() => {
    const c = new AbortController();
    setError(undefined);
    reviewGame(game, { preset: settings().analysis, signal: c.signal, onProgress: setP })
      .then(() => play('fini'))
      .catch((e) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : String(e)); });
    return () => c.abort();
  }, [game.id, run]);
  return (
    <Page title="Analyse en cours" parent="/parties">
      {error
        ? <Empty mood="inquiet" title="L’analyse s’est arrêtée" action={<Button kind="go" onClick={() => again((n) => n + 1)}>Réessayer</Button>}>{error}</Empty>
        : <><Coach mood="pensif">{tip}</Coach><Progress value={p} label="Analyse de la partie" /><p className="center"><small>Stockfish relit tes coups, {Math.round(p * 100)} %</small></p></>}
    </Page>
  );
}

const phaseCls = (loss: number): Cls => (loss <= 0.012 ? 'meilleur' : loss <= 0.028 ? 'bon' : loss <= 0.05 ? 'imprecision' : loss <= 0.08 ? 'erreur' : 'gaffe');
const PHASES = { ouverture: 'Ouverture', milieu: 'Milieu', finale: 'Finale' };

function Summary({ game, parsed, review, me }: Data) {
  const { startFen, plies } = parsed;
  const st = useMemo(() => story(game, startFen, plies, review), [game.id, review]);
  const cards = useRows('cards');
  const mine = cards?.filter((c) => c.kind === 'erreur' && c.info.gameId === game.id).length ?? 0;
  const foe = other(me);
  const sum = game.summary;
  const ph = { [me]: phaseStats(startFen, review, me), [foe]: phaseStats(startFen, review, foe) } as Record<Color, ReturnType<typeof phaseStats>>;
  const open = (i?: number) => go(`/partie/${game.id}/coups${i === undefined ? '' : `?c=${i}`}`);
  const name = (c: Color) => (c === 'white' ? game.white : game.black);
  const count = (c: Color, k: Cls) => sum?.counts[c][k] ?? 0;
  return (
    <Page title="Bilan de la partie" parent="/parties" className="summary">
      <Coach mood={st.mood} badge={st.title}>{st.text}</Coach>
      <Graph scores={review.evals.map((e) => e.s)} classes={review.moves.map((m) => m.cls)} side={me} onSelect={(i) => open(i)} />
      <table className="report">
        <thead>
          <tr><td /><th scope="col"><i className={`stone ${me}`} />{name(me)}</th><td /><th scope="col"><i className={`stone ${foe}`} />{name(foe)}</th></tr>
        </thead>
        <tbody>
          <tr className="acc"><th scope="row">Précision</th><td><b className={me}>{review.accuracy[me].toFixed(1).replace('.', ',')}</b></td><td /><td><b className={foe}>{review.accuracy[foe].toFixed(1).replace('.', ',')}</b></td></tr>
          {ORDER.map((k) => (count(me, k) + count(foe, k) > 0 || ['brillant', 'superbe', 'meilleur', 'erreur', 'gaffe'].includes(k)) && (
            <tr key={k} style={{ '--c': CLASSES[k].color } as CSSProperties}><th scope="row">{CLASSES[k].label}</th><td className="n">{count(me, k)}</td><td><ClsIcon cls={k} size={24} /></td><td className="n">{count(foe, k)}</td></tr>
          ))}
          {sum && <tr className="lvl"><th scope="row">Niveau de jeu</th><td><b>{sum.rating[me]}</b></td><td /><td><b>{sum.rating[foe]}</b></td></tr>}
          {(['ouverture', 'milieu', 'finale'] as const).map((k, i) => (ph[me][i].moves > 0 || ph[foe][i].moves > 0) && (
            <tr key={k}><th scope="row">{PHASES[k]}</th><td>{ph[me][i].moves ? <ClsIcon cls={phaseCls(ph[me][i].loss)} /> : '–'}</td><td /><td>{ph[foe][i].moves ? <ClsIcon cls={phaseCls(ph[foe][i].loss)} /> : '–'}</td></tr>
          ))}
        </tbody>
      </table>
      {review.opening && <p className="center"><small>{review.opening.name} ({review.opening.eco})</small></p>}
      {mine > 0 && <Button wide icon={<Target size={20} />} onClick={() => go(`/puzzles/erreurs?partie=${game.id}`)}>Rejouer mes erreurs ({mine})</Button>}
      <div className="stick"><Button kind="go" big wide icon={<Play size={22} />} onClick={() => open()}>Revoir la partie</Button></div>
    </Page>
  );
}

interface Branch { at: number; plies: Ply[]; i: number }
interface Retry { i: number; status: 'joue' | 'attend' | 'ok' | 'non'; text?: string; hint: number; fen: string; last?: string; uci?: string }

function Walk({ game, parsed, review, me }: Data) {
  const { startFen, plies } = parsed;
  const asked = Number(new URLSearchParams(location.hash.split('?')[1]).get('c') ?? -1);
  const moments = useMemo(() => keyMoments(startFen, review), [review]);
  const [idx, setIdx] = useState(() => (Number.isInteger(asked) ? Math.max(-1, Math.min(plies.length - 1, asked)) : -1));
  const [side, setSide] = useState<Color>(me);
  const [branch, setBranch] = useState<Branch>();
  const [retry, setRetry] = useState<Retry>();
  const [spar, setSpar] = useState<SparStart & { shown: boolean }>();
  const showBar = useApp((s) => s.profile.settings.evalBar);
  const seen = useRef(new Map<string, PosEval>());

  const fenAt = (i: number) => (i < 0 ? startFen : plies[i].fen);
  const fen = retry ? retry.fen : branch ? branch.plies[branch.i].fen : fenAt(idx);
  const last = retry ? retry.last : branch ? branch.plies[branch.i].uci : plies[idx]?.uci;
  const live = useEngine(branch ? fen : undefined, { nodes: 500_000, multipv: 2 });
  if (live) seen.current.set(fen, live);
  const stored = review.evals[(retry ? retry.i - 1 : idx) + 1];
  const score = branch ? live?.lines[0]?.score : stored.s;

  const select = useCallback((i: number) => {
    hush();
    setRetry(undefined);
    setBranch(undefined);
    setIdx((cur) => { if (i === cur + 1 && plies[i]) play(moveSound(plies[i].san)); return i; });
  }, [plies]);

  const m = idx >= 0 ? review.moves[idx] : undefined;
  const mover = idx >= 0 ? plyColor(startFen, idx) : undefined;
  const opening = m?.cls === 'theorie' ? review.opening?.name : undefined;
  const ex = useMemo(
    () => (m ? explainMove(contextFor(startFen, plies, review.evals, idx, m.cls, mover === me, idx === review.opening?.ply ? opening : undefined)) : undefined),
    [idx, review, me],
  );
  useEffect(() => { if (m && ex && !branch && !retry) say(`${CLASSES[m.cls].label}. ${ex.text}`); }, [idx, branch, retry === undefined]);
  useEffect(() => hush, []);

  const bestUci = idx >= 0 ? review.evals[idx].pv[0] : undefined;
  const bad = !!m && !!CLASSES[m.cls].bad;
  const arrows: Arrow[] = [];
  if (!branch && !retry && bad && bestUci && bestUci !== plies[idx].uci) arrows.push({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), brush: 'bon' });
  if (branch && live?.lines[0]?.pv[0]) arrows.push({ from: live.lines[0].pv[0].slice(0, 2), to: live.lines[0].pv[0].slice(2, 4), brush: 'idee' });
  const tint: Record<string, string> = {};
  if (retry?.hint && bestUci) {
    tint[bestUci.slice(0, 2)] = 'indice';
    if (retry.hint > 1) arrows.push({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), brush: 'bon' });
  }

  const branchCls = (() => {
    if (!branch || !live) return undefined;
    const pre = branch.i > 0 ? branch.plies[branch.i - 1].fen : fenAt(branch.at);
    const st = branch.i > 0 ? undefined : review.evals[branch.at + 1];
    const before = seen.current.get(pre) ?? (st && { lines: [{ score: st.s, pv: st.pv }, ...(st.s2 === undefined ? [] : [{ score: st.s2, pv: [] as string[] }])], depth: st.d });
    if (!before) return undefined;
    return classify({ fen: pre, uci: branch.plies[branch.i].uci, color: posFromFen(pre).turn, before, after: live, prevLoss: 0, inBook: false, legalCount: 9 }).cls;
  })();

  const mark = retry
    ? retry.uci && retry.status !== 'joue' ? { square: retry.uci.slice(2, 4), cls: (retry.status === 'ok' ? 'meilleur' : retry.status === 'non' ? 'manque' : 'force') as Cls } : undefined
    : branch ? (branchCls && { square: branch.plies[branch.i].uci.slice(2, 4), cls: branchCls })
    : m && idx >= 0 ? { square: plies[idx].uci.slice(2, 4), cls: m.cls } : undefined;

  const showBest = () => {
    if (idx < 0) return;
    const line = review.evals[idx].pv;
    let pos = posFromFen(fenAt(idx - 1));
    const out: Ply[] = [];
    for (const u of line.slice(0, 8)) { const r = playUci(pos, u); if (!r) break; out.push(r.ply); pos = r.pos; }
    if (out.length) { play(moveSound(out[0].san)); setRetry(undefined); setBranch({ at: idx - 1, plies: out, i: 0 }); }
  };

  const startRetry = () => { hush(); setBranch(undefined); setRetry({ i: idx, status: 'joue', hint: 0, fen: fenAt(idx - 1), last: plies[idx - 1]?.uci }); };

  const onMove = async (uci: string) => {
    const pos = posFromFen(fen);
    const r = playUci(pos, uci);
    if (!r) return;
    play(moveSound(r.ply.san));
    if (retry) {
      const st = review.evals[retry.i];
      const good = (text: string) => { play('bon'); setRetry({ ...retry, status: 'ok', fen: r.ply.fen, last: uci, uci, text }); };
      if (uci === st.pv[0]) { good(`Exactement : ${showSan(r.ply.san)} était le meilleur coup.`); return; }
      setRetry({ ...retry, status: 'attend', fen: r.ply.fen, last: uci, uci });
      const e = await stockfish().search(r.ply.fen, { nodes: 250_000, multipv: 1 }).catch(() => undefined);
      const loss = e ? expected(st.s, me) - expected(e.lines[0].score, me) : 0;
      if (!e || loss <= 0.03) { good(`${showSan(r.ply.san)} fonctionne aussi très bien.`); return; }
      const why = explainMove({ fen: retry.fen, uci, cls: loss > 0.2 ? 'gaffe' : loss > 0.1 ? 'erreur' : 'imprecision', mine: true, bestPv: st.pv, replyPv: e.lines[0].pv, before: st.s, after: e.lines[0].score });
      play('rate');
      setRetry({ ...retry, status: 'non', fen: r.ply.fen, last: uci, uci, text: withoutAnswer(why.text, retry.fen, st.pv[0], 'Ce n’est pas encore ça.') });
      return;
    }
    if (branch) { setBranch({ ...branch, plies: [...branch.plies.slice(0, branch.i + 1), r.ply], i: branch.i + 1 }); return; }
    if (plies[idx + 1]?.uci === uci) { setIdx(idx + 1); return; }
    setBranch({ at: idx, plies: [r.ply], i: 0 });
  };

  /** Jouer d'ici : après un de tes coups ratés, on repart juste avant, pour le comparer au meilleur. */
  const startSpar = () => {
    hush();
    if (branch) { setSpar({ fen, me: side, last, shown: true }); return; }
    const i = retry ? retry.i : bad && mover === me ? idx : idx + 1;
    const known = review.evals[i]?.pv[0];
    const own = plyColor(startFen, i) === me;
    setSpar({ fen: fenAt(i - 1), me, last: plies[i - 1]?.uci, mine: own ? plies[i]?.uci : undefined, best: own ? known : undefined, shown: !retry || retry.status === 'ok' });
  };
  if (spar) return <Spar {...spar} onClose={(seen) => { setSpar(undefined); if (seen && retry?.status === 'joue') setRetry({ ...retry, hint: 2 }); }} />;
  const over = !retry && !(bad && mover === me) && posFromFen(fen).isEnd();

  const nextMoment = moments.find((x) => x > idx);
  const nav = branch
    ? { idx: branch.i, max: branch.plies.length - 1, min: -1, onSelect: (i: number) => { if (i < 0) setBranch(undefined); else { play(moveSound(branch.plies[i].san)); setBranch({ ...branch, i }); } } }
    : { idx, max: plies.length - 1, min: -1, onSelect: select };

  const badge = retry
    ? <>{retry.status === 'ok' ? 'Trouvé !' : retry.status === 'non' ? 'Pas tout à fait' : 'À toi de trouver mieux'}</>
    : branch
      ? <>{branchCls && <ClsIcon cls={branchCls} />}<span>{showSan(branch.plies[branch.i].san)}</span>{live && <EvalPill score={live.lines[0].score} />}</>
      : m
        ? <><ClsIcon cls={m.cls} /><span>{showSan(plies[idx].san)} : {CLASSES[m.cls].label.toLowerCase()}</span><EvalPill score={stored.s} /></>
        : <span>On y va !</span>;
  const text = retry
    ? retry.text ?? (retry.status === 'attend' ? 'Voyons voir…' : retry.hint ? hintFor(retry.fen, review.evals[retry.i].pv[0]).text : `Dans la partie : ${showSan(plies[retry.i].san)}. Que jouerais-tu à la place ?`)
    : branch
      ? live ? <>Suite prévue : {sanLine(fen, live.lines[0].pv.slice(0, 5)).map((s) => showSan(s)).join(' ') || 'la partie est finie.'}</> : 'Je calcule…'
      : ex?.text ?? 'Avance coup par coup, ou saute au premier moment clé. Tu peux aussi bouger les pièces pour essayer tes idées.';

  const bottom = other(side) === 'white' ? 'black' : 'white';
  const bar = (c: Color) => <PlayerBar name={c === 'white' ? game.white : game.black} elo={c === 'white' ? game.whiteElo : game.blackElo} color={c} captured={<Taken fen={fen} by={c} />} clock={clockAt(plies, branch ? branch.at : idx, c, startFen)} />;
  return (
    <div className="page">
      <Header title="Revue" onBack={() => go(`/partie/${game.id}`, true)} actions={<>
        <IconButton label="Analyser librement" onClick={() => go(`/analyse?fen=${encodeURIComponent(fen)}&cote=${side}`)}><Search size={21} /></IconButton>
        <IconButton label="Tourner l'échiquier" onClick={() => setSide(other(side))}><ArrowUpDown size={21} /></IconButton>
      </>} />
      <div className="stage review">
        <div className="stage-main">
          <Coach compact mood={retry ? (retry.status === 'ok' ? 'fier' : retry.status === 'non' ? 'inquiet' : 'pensif') : branch ? 'pensif' : moodOf(m?.cls, mover === me)} badge={badge}>{text}</Coach>
          {bar(other(bottom))}
          {showBar && <EvalBar score={score} side={side} />}
          <Board fen={fen} side={side} last={last} play={retry ? (retry.status === 'joue' ? me : null) : 'both'} onMove={onMove} arrows={arrows} tint={tint} mark={mark} />
          {bar(bottom)}
        </div>
        <div className="stage-side">
          <Moves plies={plies} first={plyColor(startFen, 0)} number={posFromFen(startFen).fullmoves} idx={retry ? retry.i : branch ? branch.at : idx} onSelect={select} classes={review.moves.map((x) => x.cls)} />
          <div className="bottom">
            {retry ? (
              <div className="btns">
                {retry.status === 'non' && <Button kind="go" icon={<RotateCcw size={19} />} onClick={() => setRetry({ ...retry, status: 'joue', fen: fenAt(retry.i - 1), last: plies[retry.i - 1]?.uci, text: undefined, uci: undefined })}>Réessayer</Button>}
                {retry.status === 'joue' && <Button icon={<Lightbulb size={19} />} disabled={retry.hint > 1} onClick={() => setRetry({ ...retry, hint: Math.min(2, retry.hint + 1) })}>{retry.hint ? 'Montrer le coup' : 'Indice'}</Button>}
                {retry.status !== 'attend' && <IconButton label="Jouer la position" onClick={startSpar}><Swords size={22} /></IconButton>}
                {retry.status === 'ok'
                  ? <Button kind="go" icon={<ArrowRight size={19} />} onClick={() => (nextMoment === undefined ? go(`/partie/${game.id}`, true) : select(nextMoment))}>{nextMoment === undefined ? 'Retour au bilan' : 'Moment suivant'}</Button>
                  : <Button onClick={() => setRetry(undefined)}>Quitter</Button>}
              </div>
            ) : (
              <div className="tools">
                <div className="review-actions">
                  {branch
                    ? <Tool icon={<Undo2 size={22} />} label="La partie" onClick={() => setBranch(undefined)} />
                    : <>
                      {bad && mover === me && <Tool icon={<RotateCcw size={22} />} label="Réessayer" onClick={startRetry} />}
                      {m && bestUci && plies[idx].uci !== bestUci && <Tool icon={<Star size={22} />} label="Meilleur" onClick={showBest} />}
                    </>}
                  <Tool icon={<Swords size={22} />} label="Jouer" title="Jouer la position" disabled={over} onClick={startSpar} />
                </div>
                <StepTools {...nav} />
                {!branch && <Tool main icon={<ArrowRight size={22} />} label={nextMoment === undefined ? 'Bilan' : 'Moment clé'} onClick={() => (nextMoment === undefined ? go(`/partie/${game.id}`, true) : select(nextMoment))} />}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const moodOf = (c: Cls | undefined, mine: boolean) => {
  if (!c) return 'content' as const;
  if (c === 'brillant' || c === 'superbe') return mine ? ('fier' as const) : ('surpris' as const);
  if (c === 'gaffe' || c === 'erreur' || c === 'manque') return mine ? ('inquiet' as const) : ('surpris' as const);
  return c === 'imprecision' ? ('pensif' as const) : ('content' as const);
};

function clockAt(plies: Ply[], idx: number, c: Color, startFen: string): string | undefined {
  for (let i = idx; i >= 0; i--) {
    if (plyColor(startFen, i) !== c) continue;
    const s = plies[i]?.clock;
    return s === undefined ? undefined : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  }
  return undefined;
}
