import { useEffect, useReducer, useRef, useState } from 'react';
import { Lightbulb, RotateCcw, Settings2, SkipBack, Star, Undo2 } from 'lucide-react';
import { epdOfFen, gameEnd, plyColor, playUci, posFromFen, sanOf, type Color, type Ply } from '../lib/chess/core';
import { explainMove, hintFor, inShort, withoutAnswer } from '../lib/chess/explain';
import { showSan } from '../lib/chess/french';
import { opponentMove } from '../lib/coach/play';
import { stockfish } from '../lib/engine/stockfish';
import { useLayer } from '../lib/hooks';
import { terminalEval } from '../lib/review/analyze';
import { CLASSES, type Cls } from '../lib/review/classes';
import { classify, type PosEval } from '../lib/review/classify';
import { expected, pct } from '../lib/review/score';
import { moveSound, play } from '../lib/sound';
import { hush, say } from '../lib/speech';
import { useApp } from '../lib/state';
import { Board, type Arrow } from './Board';
import { ClsIcon } from './clsIcon';
import { EvalBar, EvalPill, Moves, Tool } from './game';
import type { Mood } from './Mascot';
import { Coach, Header, IconButton, Segmented, Sheet, Toggle } from './ui';

export interface SparStart {
  fen: string;
  me: Color;
  /** Coup qui a mené ici, pour le surligner. */
  last?: string;
  /** Coup que tu avais joué. */
  mine?: string;
  /** Meilleur coup, s'il est déjà connu. */
  best?: string;
}
interface Step { ply: Ply; cls?: Cls; text?: string }
interface Try { uci: string; cls?: Cls; chance?: number }
const ENDS: Record<string, string> = { pat: 'Pat : partie nulle.', materiel: 'Plus assez de pièces pour mater : partie nulle.', repetition: 'La position est revenue trois fois : partie nulle.', '50coups': '50 coups sans prise ni pion : partie nulle.' };
const NODES = 320_000;

/**
 * Jouer une position pour la comprendre : Stockfish tient l'autre camp, chaque coup est expliqué,
 * et on compare le meilleur coup au sien autant de fois qu'on veut.
 */
export function Spar({ fen: base, me: asked, last, mine, best: known, shown = true, onClose }: SparStart & {
  /** Le meilleur coup peut être nommé sans gâcher l'exercice. */
  shown?: boolean;
  /** `seen` : le meilleur coup a été montré. */
  onClose: (seen: boolean) => void;
}) {
  const { evalBar, coachLevel } = useApp((s) => s.profile.settings);
  const set = useApp((s) => s.set);
  const [me, setMe] = useState(asked);
  const [strong, setStrong] = useState(true);
  const [line, setLine] = useState<Step[]>([]);
  const [at, setAt] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState(0);
  const [seen, setSeen] = useState(shown);
  const [tries, setTries] = useState<Try[]>(() => (mine && mine !== known ? [{ uci: mine }] : []));
  const [error, setError] = useState<string>();
  const [menu, setMenu] = useState(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const close = useLayer(() => { hush(); onClose(seen); });

  const live = useRef({ line: [] as Step[], me: asked, strong: true, epoch: 0 });
  const evals = useRef(new Map<string, { e: PosEval; multi: number }>());
  const abort = useRef<AbortController>(undefined);

  const fenAt = (l: Step[], i: number) => (i < 0 ? base : l[i].ply.fen);
  const evalOf = (fen: string) => evals.current.get(fen)?.e;
  const evalAt = async (fen: string, multi: number, signal: AbortSignal): Promise<PosEval> => {
    const hit = evals.current.get(fen);
    if (hit && hit.multi >= multi) return hit.e;
    const e = terminalEval(fen) ?? await stockfish().search(fen, { nodes: NODES, multipv: multi, signal });
    evals.current.set(fen, { e, multi });
    redraw();
    return e;
  };
  /** Annule ce qui est en cours et ouvre un nouveau tour. */
  const turn = () => {
    abort.current?.abort();
    const c = new AbortController();
    abort.current = c;
    const epoch = ++live.current.epoch;
    setHint(0); setError(undefined);
    return { signal: c.signal, stale: () => live.current.epoch !== epoch };
  };
  const commit = (l: Step[]) => { live.current.line = l; setLine(l); setAt(l.length - 1); };
  const ended = (l: Step[]) => gameEnd(posFromFen(fenAt(l, l.length - 1)), [epdOfFen(base), ...l.map((s) => epdOfFen(s.ply.fen))]);
  const fail = (signal: AbortSignal, e: unknown) => { if (!signal.aborted) { setBusy(false); setError(e instanceof Error ? e.message : String(e)); } };

  const best = known ?? evalOf(base)?.lines[0].pv[0];
  const mineFirst = plyColor(base, 0) === me;

  /** Réponse de l'autre camp à la fin de la ligne. */
  const answer = async (t: ReturnType<typeof turn>, since = Date.now()) => {
    const kept = live.current.line;
    const fen = fenAt(kept, kept.length - 1);
    const e = await evalAt(fen, 1, t.signal);
    const uci = live.current.strong ? e.lines[0].pv[0] : await opponentMove(fen, { elo: coachLevel, style: { temperature: 0.8, topP: 0.95 } }, coachLevel, t.signal);
    await new Promise((r) => setTimeout(r, Math.max(0, 750 - (Date.now() - since))));
    if (t.stale()) return;
    const r = playUci(posFromFen(fen), uci);
    if (!r) throw new Error(`Coup illégal : ${uci}`);
    const prev = kept.at(-1)?.ply;
    const next = [...kept, { ply: r.ply, text: inShort(fen, r.ply.uci, false, { scoreAfter: live.current.strong ? e.lines[0].score : undefined, recapture: !!prev && prev.san.includes('x') && prev.uci.slice(2, 4) === r.ply.uci.slice(2, 4) }) }];
    commit(next);
    play(moveSound(r.ply.san));
    setBusy(false);
    if (ended(next)) { play('fini'); return; }
    await evalAt(r.ply.fen, 2, t.signal);
  };

  const playMine = async (uci: string, from: number) => {
    const kept = live.current.line.slice(0, from + 1);
    const fen = fenAt(kept, from);
    const pos = posFromFen(fen);
    const r = playUci(pos, uci);
    if (!r) return;
    const t = turn();
    const since = Date.now();
    const first = !kept.length;
    hush(); setBusy(true);
    commit([...kept, { ply: r.ply }]);
    play(moveSound(r.ply.san));
    try {
      const before = await evalAt(fen, 2, t.signal);
      const after = await evalAt(r.ply.fen, 1, t.signal);
      if (t.stale()) return;
      const top = first && known ? known : before.lines[0].pv[0];
      let legal = 0;
      for (const d of pos.allDests().values()) legal += d.size();
      const prev = kept.at(-1)?.ply.uci ?? last;
      let { cls } = classify({ fen, uci, color: pos.turn, before, after, prevLoss: 0, prevTo: prev?.slice(2, 4), inBook: false, legalCount: legal, rating: coachLevel });
      if (uci === top && !['brillant', 'superbe', 'force'].includes(cls)) cls = 'meilleur';
      const full = explainMove({
        fen, uci, cls, mine: true, bestPv: first && known && known !== before.lines[0].pv[0] ? [known] : before.lines[0].pv, replyPv: after.lines[0].pv,
        before: before.lines[0].score, after: after.lines[0].score, second: before.lines[1]?.score, recapture: !!prev && prev.slice(2, 4) === uci.slice(2, 4),
      }).text;
      const found = uci === top;
      if (first) {
        const tried: Try = { uci, cls, chance: expected(after.lines[0].score, pos.turn) };
        if (found) setSeen(true);
        else setTries((l) => (l.some((x) => x.uci === uci) ? l.map((x) => (x.uci === uci ? tried : x)) : [...l, tried]));
      }
      // Le meilleur coup reste caché tant que tu le cherches encore.
      const text = first && !seen && !found ? withoutAnswer(full, fen, top, 'Un autre coup était bien plus fort. Cherche-le, ou touche « Le meilleur ».') : full;
      const next = [...kept, { ply: r.ply, cls, text }];
      live.current.line = next; setLine(next);
      if (ended(next)) { setBusy(false); play('fini'); return; }
      await answer(t, since);
    } catch (e) { fail(t.signal, e); }
  };

  /** Mon tour : prépare l'indice et le jugement du prochain coup. Sinon, l'autre camp joue. */
  const resume = () => {
    const l = live.current.line;
    const t = turn();
    if (ended(l)) { setBusy(false); return; }
    if (posFromFen(fenAt(l, l.length - 1)).turn === live.current.me) { setBusy(false); evalAt(fenAt(l, l.length - 1), 2, t.signal).catch((e) => fail(t.signal, e)); }
    else { setBusy(true); answer(t).catch((e) => fail(t.signal, e)); }
  };
  useEffect(() => {
    const t = turn();
    void (async () => {
      const e = await evalAt(base, 2, t.signal);
      // Tes chances après le coup de la partie, pour comparer tout de suite.
      if (mine && mine !== known && mineFirst) {
        const r = playUci(posFromFen(base), mine);
        if (r) {
          const a = await evalAt(r.ply.fen, 1, t.signal);
          const c = posFromFen(base).turn;
          const { cls } = classify({ fen: base, uci: mine, color: c, before: e, after: a, prevLoss: 0, inBook: false, legalCount: 9, rating: coachLevel });
          setTries((l) => l.map((x) => (x.uci === mine && x.chance === undefined ? { uci: mine, cls, chance: expected(a.lines[0].score, c) } : x)));
        }
      }
      if (!mineFirst && !t.stale()) resume();
    })().catch((x) => fail(t.signal, x));
    return () => { live.current.epoch++; abort.current?.abort(); hush(); };
  }, []);

  const swap = (c: Color) => { live.current.me = c; setMe(c); setMenu(false); resume(); };
  const goTo = (i: number) => {
    hush(); setHint(0);
    if (i === at + 1 && line[i]) play(moveSound(line[i].ply.san));
    setAt(i);
    if (i === live.current.line.length - 1) resume();
  };
  const fen = fenAt(line, at);
  const pos = posFromFen(fen);
  const atEnd = at === line.length - 1;
  const end = atEnd ? ended(line) : undefined;
  const myTurn = pos.turn === me && !end;
  const e = evalOf(fen);
  const top = at < 0 && known ? known : e?.lines[0].pv[0];

  const showMe = async () => {
    const from = at;
    if (top) { void playMine(top, from); return; }
    const t = turn();
    setBusy(true);
    try { const x = await evalAt(fen, 2, t.signal); if (!t.stale()) void playMine(x.lines[0].pv[0], from); } catch (x) { fail(t.signal, x); }
  };
  /** Revient à ton coup précédent. */
  const undo = () => {
    let i = at - 1;
    while (i >= 0 && posFromFen(fenAt(line, i)).turn !== me) i--;
    turn(); setBusy(false); goTo(Math.max(-1, i));
  };

  const step = at >= 0 ? line[at] : undefined;
  const stepMine = step && plyColor(base, at) === me;
  const own = stepMine ? step : at > 0 ? line[at - 1] : undefined;
  const reply = step && !stepMine ? step : undefined;
  const h = hint && top ? hintFor(fen, top, e?.lines[0].score).text : undefined;
  const bubble: { mood: Mood; badge: React.ReactNode; text: React.ReactNode; voice: string } = (() => {
    const pill = e && (seen || at >= 0) ? <EvalPill score={e.lines[0].score} /> : null;
    if (error) return { mood: 'inquiet', badge: 'Le moteur s’est arrêté', text: `${error}. Reviens au début pour recommencer.`, voice: '' };
    if (end) {
      const won = end.winner === me;
      const text = end.winner ? (won ? 'Échec et mat, tu gagnes ! Reviens au début pour comparer avec un autre coup.' : 'Échec et mat pour ton adversaire. Reprends, ou repars du début.') : ENDS[end.reason];
      return { mood: won ? 'fier' : end.winner ? 'inquiet' : 'content', badge: won ? 'Gagné !' : end.winner ? 'Perdu' : 'Partie nulle', text, voice: text };
    }
    if (h) return { mood: 'pensif', badge: hint > 1 ? 'Le meilleur coup' : 'Indice', text: hint > 1 ? inShort(fen, top!, true, { scoreAfter: e?.lines[0].score }) : h, voice: h };
    if (own) {
      const answerText = reply?.text && !own.text?.includes(showSan(reply.ply.san)) ? `Réponse : ${reply.text}` : '';
      return {
        mood: !own.cls ? 'pensif' : ['brillant', 'superbe'].includes(own.cls) ? 'fier' : ['gaffe', 'erreur'].includes(own.cls) ? 'inquiet' : 'content',
        badge: <>{own.cls && <ClsIcon cls={own.cls} />}<span>{showSan(own.ply.san)}{own.cls && ` : ${CLASSES[own.cls].label.toLowerCase()}`}</span>{pill}</>,
        text: <>{own.text ?? 'Voyons voir…'}{answerText && <span className="reply">{answerText}</span>}</>, voice: `${own.text ?? ''} ${answerText}`,
      };
    }
    if (reply) return { mood: 'pensif', badge: <><span>Ton adversaire joue {showSan(reply.ply.san)}</span>{pill}</>, text: `${reply.text} À toi.`, voice: reply.text ?? '' };
    if (!mineFirst) return { mood: 'pensif', badge: 'À ton adversaire', text: 'Je joue pour lui, au mieux. Ensuite, c’est à toi.', voice: '' };
    return line.length
      ? { mood: 'content', badge: 'Retour au début', text: 'Essaie un autre coup et compare. Les % sont tes chances de gagner.', voice: '' }
      : { mood: 'content', badge: 'Joue pour comprendre', text: `Essaie ${mine && mine !== best ? 'le meilleur coup, puis le tien' : 'tes idées'} : je réponds pour ton adversaire et je t’explique. Les % sont tes chances de gagner.`, voice: '' };
  })();
  const spoken = bubble.voice.trim();
  useEffect(() => { if (spoken && !busy) say(spoken); }, [spoken, busy]);

  const arrows: Arrow[] = hint > 1 && top ? [{ from: top.slice(0, 2), to: top.slice(2, 4), brush: 'bon' }] : [];
  const chance = evalOf(base) ? expected(evalOf(base)!.lines[0].score, plyColor(base, 0)) : undefined;
  return (
    <div className="page">
      <Header title="Jouer la position" onBack={close} actions={<IconButton label="Options" onClick={() => setMenu(true)}><Settings2 size={22} /></IconButton>} />
      <div className="stage game spar">
        <div className="stage-main">
          <Coach compact mood={bubble.mood} badge={bubble.badge}>{bubble.text}</Coach>
          {evalBar && <EvalBar score={e?.lines[0].score} side={me} />}
          <Board
            fen={fen} side={me} last={step?.ply.uci ?? last} play={myTurn && !busy ? me : null} onMove={(uci) => void playMine(uci, at)} arrows={arrows}
            tint={hint === 1 && top ? { [top.slice(0, 2)]: 'indice' } : undefined} mark={step?.cls ? { square: step.ply.uci.slice(2, 4), cls: step.cls } : undefined}
          />
        </div>
        <div className="stage-side">
          {mineFirst && (
            <div className="tries" role="group" aria-label="Coups à comparer">
              <button type="button" className={`try ${best && line[0]?.ply.uci === best ? 'on' : ''}`} disabled={!best} onClick={() => { setSeen(true); void playMine(best!, -1); }}>
                <ClsIcon cls="meilleur" size={18} /><span>{seen && best ? showSan(sanOf(base, best)) : 'Le meilleur'}</span>{chance !== undefined && <b>{pct(chance)}</b>}
              </button>
              {tries.filter((x) => x.uci !== best).map((x) => (
                <button key={x.uci} type="button" className={`try ${line[0]?.ply.uci === x.uci ? 'on' : ''}`} onClick={() => void playMine(x.uci, -1)}>
                  {x.cls && <ClsIcon cls={x.cls} size={18} />}<span>{x.uci === mine && 'Ton coup '}{showSan(sanOf(base, x.uci))}</span>{x.chance !== undefined && <b>{pct(x.chance)}</b>}
                </button>
              ))}
            </div>
          )}
          <Moves plies={line.map((s) => s.ply)} first={plyColor(base, 0)} number={posFromFen(base).fullmoves} idx={at} onSelect={goTo} classes={line.map((s) => s.cls)} />
          <div className="bottom">
            <div className="tools">
              <Tool icon={<SkipBack size={22} />} label="Début" disabled={at < 0} onClick={() => { if (!mineFirst) commit([]); else { turn(); setBusy(false); } goTo(-1); }} />
              <Tool icon={<Undo2 size={22} />} label="Reprendre" disabled={at < (mineFirst ? 0 : 1)} onClick={undo} />
              <Tool icon={<Lightbulb size={22} />} label={hint ? 'Le coup' : 'Indice'} disabled={!myTurn || busy || hint > 1 || !top} onClick={() => { if (hint && at < 0) setSeen(true); setHint(hint + 1); }} />
              {end
                ? <Tool main icon={<RotateCcw size={22} />} label="Rejouer" onClick={() => { commit([]); goTo(-1); }} />
                : <Tool main icon={<Star size={22} />} label="Montre-moi" disabled={!myTurn || busy} onClick={() => { if (at < 0) setSeen(true); void showMe(); }} />}
            </div>
          </div>
        </div>
      </div>
      {menu && (
        <Sheet title="Options" onClose={() => setMenu(false)}>
          <div className="stack"><h3>Ton adversaire répond</h3>
            <Segmented label="Ton adversaire répond" value={strong ? 1 : 0} onChange={(v) => { live.current.strong = !!v; setStrong(!!v); }} options={[{ value: 1, label: 'Au mieux' }, { value: 0, label: `Comme un ${coachLevel}` }]} />
          </div>
          <div className="stack"><h3>Tu joues</h3>
            <Segmented label="Tu joues" value={me} onChange={swap} options={[{ value: 'white', label: 'Les blancs' }, { value: 'black', label: 'Les noirs' }]} />
          </div>
          <div className="list"><Toggle label="Barre d’évaluation" sub="Montre qui a l’avantage" on={evalBar} onChange={(v) => void set({ evalBar: v })} /></div>
        </Sheet>
      )}
    </div>
  );
}
