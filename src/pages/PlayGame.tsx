import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Flag, Lightbulb, RotateCcw, Settings2, Undo2 } from 'lucide-react';
import { Board, type Arrow } from '../components/Board';
import { BotFace } from '../components/BotFace';
import { ClsIcon } from '../components/clsIcon';
import { EvalBar, EvalPill, Moves, PlayerBar } from '../components/game';
import type { Mood } from '../components/Mascot';
import { Taken } from '../components/Taken';
import { Button, Coach, Header, IconButton, Sheet, Toggle } from '../components/ui';
import { buildPgn, epdOf, epdOfFen, gameEnd, legalMove, other, plyColor, playUci, posFromFen, type Color, type Ply } from '../lib/chess/core';
import { describeThreat, explainMove, hintFor, withoutAnswer } from '../lib/chess/explain';
import { showSan } from '../lib/chess/french';
import { withTurn } from '../lib/chess/tactics';
import { fenOf } from '../lib/chess/core';
import { botById, type Bot } from '../lib/coach/bots';
import { opponentMove, thinkTime } from '../lib/coach/play';
import { botLine } from '../lib/coach/lines';
import { clearGame, saveGame, loadGame, type LiveGame } from '../lib/coach/live';
import { put } from '../lib/db/local';
import { loadMaia } from '../lib/engine/maia';
import { stockfish } from '../lib/engine/stockfish';
import { useInterval, useMaia, useWakeLock } from '../lib/hooks';
import { loadBook, type Book } from '../lib/openings';
import { terminalEval } from '../lib/review/analyze';
import { CLASSES, type Cls } from '../lib/review/classes';
import { classify, type PosEval } from '../lib/review/classify';
import { expected } from '../lib/review/score';
import { go } from '../lib/router';
import { moveSound, play } from '../lib/sound';
import { hush, say } from '../lib/speech';
import { useApp } from '../lib/state';

export function PlayGame({ mode }: { mode: string; arg?: string }) {
  const [game, setGame] = useState<LiveGame | null>();
  useEffect(() => { void loadGame().then((g) => setGame(g ?? null)); }, []);
  useEffect(() => { if (game === null || mode !== 'partie') go('/jouer', true); }, [game, mode]);
  return game ? <Table key={game.id} init={game} /> : <div className="page" />;
}

interface Bubble { badge?: React.ReactNode; text: string; mood: Mood; voice?: string }
interface Over { result: '1-0' | '0-1' | '1/2-1/2'; why: string; savedId?: string }
const WHY: Record<string, string> = { mat: 'échec et mat', pat: 'pat', materiel: 'matériel insuffisant', repetition: 'triple répétition', '50coups': 'règle des 50 coups' };
const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return ms < 10_000 ? `0:${(Math.max(0, ms) / 1000).toFixed(1).padStart(4, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function Table({ init }: { init: LiveGame }) {
  const profile = useApp((s) => s.profile);
  const set = useApp((s) => s.set);
  const st = profile.settings;
  const coach = init.kind === 'coach';
  const bot: Bot | undefined = init.bot ? botById(init.bot) : undefined;
  const me = init.me;
  const foe = other(me);
  const foeName = bot?.name ?? 'Adversaire';

  const [plies, setPlies] = useState<Ply[]>(init.plies);
  const [idx, setIdx] = useState(init.plies.length - 1);
  const [bubble, setBubble] = useState<Bubble>(() => ({ mood: 'content', text: coach ? 'Je regarde ta partie avec toi. Joue, je te dis ce que j’en pense.' : botLine(bot!, 'debut') }));
  const [marks, setMarks] = useState<Record<number, Cls>>({});
  const [ev, setEv] = useState<{ fen: string; e: PosEval }>();
  const [threat, setThreat] = useState<{ from: string; to: string }>();
  const [hint, setHint] = useState(0);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState<Over>();
  const [menu, setMenu] = useState(false);
  const [thinking, setThinking] = useState(false);
  const maia = useMaia();
  useWakeLock(!over);

  const live = useRef({ plies: init.plies, epoch: 0, evals: new Map<string, PosEval>(), hints: init.hints, backs: init.backs, clock: init.clock && { ...init.clock }, turnAt: Date.now(), over: false });
  const abort = useRef<AbortController>(undefined);
  const book = useRef<Book>(undefined);
  const [, tick] = useState(0);

  const fenNow = () => live.current.plies.at(-1)?.fen ?? init.startFen;
  const persist = useCallback(() => {
    const l = live.current;
    if (!l.over) void saveGame({ ...init, plies: l.plies, hints: l.hints, backs: l.backs, clock: l.clock });
  }, [init]);

  const evalAt = useCallback(async (fen: string, nodes: number, multipv: number, signal?: AbortSignal): Promise<PosEval> => {
    const hit = live.current.evals.get(fen);
    if (hit && hit.lines.length >= Math.min(multipv, 2)) return hit;
    const e = terminalEval(fen) ?? await stockfish().search(fen, { nodes, multipv, signal });
    live.current.evals.set(fen, e);
    return e;
  }, []);

  /** Annule tout ce qui est en cours et ouvre un nouveau tour. */
  const turn = () => {
    abort.current?.abort();
    abort.current = new AbortController();
    live.current.epoch++;
    return { epoch: live.current.epoch, signal: abort.current.signal };
  };
  const stale = (epoch: number) => live.current.epoch !== epoch;

  const finish = useCallback((result: Over['result'], why: string) => {
    if (live.current.over) return;
    live.current.over = true;
    abort.current?.abort();
    live.current.epoch++;
    setThinking(false); setPaused(false); setThreat(undefined); setHint(0);
    const win = result === (me === 'white' ? '1-0' : '0-1');
    const draw = result === '1/2-1/2';
    const id = `roque-${init.id}`;
    const you = profile.pseudo ?? 'Toi';
    const names = { [me]: you, [foe]: foeName } as Record<Color, string>;
    const date = new Date(init.startedAt).toISOString().slice(0, 10).replace(/-/g, '.');
    const l = live.current;
    const keep = l.plies.length >= 6;
    setOver({ result, why, savedId: keep ? id : undefined });
    setBubble({
      mood: win ? 'fier' : draw ? 'content' : 'pensif',
      badge: win ? 'Tu gagnes !' : draw ? 'Partie nulle' : coach ? 'Partie perdue' : `${foeName} gagne`,
      text: coach || !bot ? `Fin : ${why}. ${win ? 'Regardons ce qui a fait la différence.' : 'Viens, on regarde ensemble où ça s’est joué.'}` : botLine(bot, win ? 'perdu' : draw ? 'nulle' : 'gagne'),
    });
    play('fini');
    void clearGame();
    if (keep) {
      void put('games', {
        id, source: coach ? 'coach' : 'bot', white: names.white, black: names.black, result, me, playedAt: Date.now(), end: why,
        whiteElo: me === 'white' ? undefined : init.elo, blackElo: me === 'black' ? undefined : init.elo,
        pgn: buildPgn({
          Event: coach ? 'Partie avec le coach' : `Partie contre ${foeName}`, Site: 'Roque', Date: date, White: names.white, Black: names.black, Result: result,
        }, l.plies, init.startFen),
      });
    }
  }, []);

  const checkEnd = (): boolean => {
    const l = live.current;
    let pos = posFromFen(init.startFen);
    const epds = [epdOf(pos), ...l.plies.map((p) => epdOfFen(p.fen))];
    pos = posFromFen(fenNow());
    const end = gameEnd(pos, epds);
    if (!end) return false;
    finish(end.winner ? (end.winner === 'white' ? '1-0' : '0-1') : '1/2-1/2', WHY[end.reason]);
    return true;
  };

  /** Pendule : le temps du camp qui vient de jouer. */
  const punch = (c: Color) => {
    const k = live.current.clock;
    const now = Date.now();
    if (k && live.current.plies.length > 2) k[c] = Math.max(0, k[c] - (now - live.current.turnAt)) + k.inc;
    live.current.turnAt = now;
  };

  const append = (p: Ply) => {
    live.current.plies = [...live.current.plies, p];
    punch(plyColor(init.startFen, live.current.plies.length - 1));
    setPlies(live.current.plies);
    setIdx(live.current.plies.length - 1);
    play(moveSound(p.san));
    persist();
  };

  const myTurn = async (after?: { before?: PosEval }) => {
    const { epoch, signal } = turn();
    setThinking(false); setHint(0); setThreat(undefined);
    const fen = fenNow();
    if (!coach && !st.evalBar && !st.suggestions) return;
    try {
      const e = await evalAt(fen, 260_000, 3, signal);
      if (stale(epoch)) return;
      setEv({ fen, e });
      if (!coach || !after) return;
      const mine = expected(e.lines[0].score, me);
      const swing = after.before ? mine - expected(after.before.lines[0].score, me) : 0;
      if (swing >= 0.14 && mine >= 0.45) {
        setBubble({ mood: 'surpris', badge: 'Occasion !', text: 'Ton adversaire vient de se tromper. Cherche le coup qui en profite.', voice: 'Occasion ! Ton adversaire vient de se tromper.' });
        return;
      }
      const pos = posFromFen(fen);
      if (pos.isCheck()) return;
      const flip = fenOf(withTurn(pos, foe));
      const te = await stockfish().search(flip, { nodes: 90_000, signal });
      if (stale(epoch)) return;
      const danger = expected(te.lines[0].score, foe) - expected(e.lines[0].score, foe);
      const d = danger >= 0.12 ? describeThreat(fen, te.lines[0].pv[0]) : undefined;
      if (d) {
        setThreat({ from: d.from, to: d.to });
        setBubble({ mood: 'inquiet', badge: 'Regarde bien', text: d.text });
      }
    } catch { /* tour annulé */ }
  };

  const foeTurn = async () => {
    const { epoch, signal } = turn();
    setPaused(false); setThinking(true); setThreat(undefined); setHint(0);
    const fen = fenNow();
    const before = live.current.evals.get(fen);
    const t0 = Date.now();
    try {
      const uci = await opponentMove(fen, { elo: init.elo, style: bot?.style ?? { temperature: 0.8, topP: 0.95 }, engine: bot?.engine }, init.elo, signal);
      const k = live.current.clock;
      const wait = Math.min(thinkTime(live.current.plies.length), k ? k[foe] / 25 : 2000) - (Date.now() - t0);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (stale(epoch)) return;
      const r = playUci(posFromFen(fen), uci);
      if (!r) throw new Error(`Coup illégal : ${uci}`);
      append(r.ply);
      setThinking(false);
      if (checkEnd()) return;
      if (!coach && bot) {
        const line = r.ply.san.includes('+') ? botLine(bot, 'echec') : r.ply.san.includes('x') && Math.random() < 0.4 ? botLine(bot, 'prise') : undefined;
        if (line) setBubble({ mood: 'content', text: line });
      }
      void myTurn({ before });
    } catch (e) {
      if (stale(epoch) || signal.aborted) return;
      setThinking(false);
      setBubble({ mood: 'inquiet', text: `Je n’arrive pas à jouer : ${e instanceof Error ? e.message : e}. Touche « Reprendre » pour relancer.` });
    }
  };

  const onMove = async (uci: string) => {
    if (over || paused || thinking) return;
    const fen = fenNow();
    const pos = posFromFen(fen);
    if (pos.turn !== me || !legalMove(pos, uci)) return;
    const r = playUci(pos, uci)!;
    const i = live.current.plies.length;
    append(r.ply);
    setThreat(undefined); setHint(0); hush();
    if (checkEnd()) return;
    if (!coach) { void foeTurn(); return; }
    const { epoch, signal } = turn();
    setThinking(true);
    try {
      const before = await evalAt(fen, 200_000, 3, signal);
      const after = await evalAt(r.ply.fen, 160_000, 1, signal);
      if (stale(epoch)) return;
      setEv({ fen: r.ply.fen, e: after });
      let legal = 0;
      for (const d of pos.allDests().values()) legal += d.size();
      const prev = live.current.plies[i - 1];
      const inBook = i < 16 && !!book.current?.has(epdOfFen(r.ply.fen));
      const { cls } = classify({ fen, uci, color: me, before, after, prevLoss: 0, prevTo: prev?.uci.slice(2, 4), inBook, legalCount: legal, rating: init.elo });
      const own = live.current.plies[i - 2];
      const ex = explainMove({
        fen, uci, cls, mine: true, bestPv: before.lines[0].pv, replyPv: after.lines[0].pv, before: before.lines[0].score, after: after.lines[0].score, second: before.lines[1]?.score,
        opening: inBook ? book.current?.name(epdOfFen(r.ply.fen))?.name : undefined, twice: own?.uci.slice(2, 4) === uci.slice(0, 2),
        recapture: !!prev && prev.uci.slice(2, 4) === uci.slice(2, 4) && prev.san.includes('x'),
      });
      setMarks((m) => ({ ...m, [i]: cls }));
      const serious = cls === 'gaffe' || cls === 'erreur';
      // Le coach ne donne pas la réponse tout de suite : il laisse d'abord chercher.
      const text = serious ? withoutAnswer(ex.text, fen, before.lines[0].pv[0], 'Ce coup te coûte cher.') : ex.text;
      setBubble({
        mood: cls === 'brillant' || cls === 'superbe' ? 'fier' : serious ? 'inquiet' : cls === 'imprecision' ? 'pensif' : 'content',
        badge: <><ClsIcon cls={cls} /><span>{showSan(r.ply.san)} : {CLASSES[cls].label.toLowerCase()}</span>{st.evalBar && <EvalPill score={after.lines[0].score} />}</>,
        text, voice: `${CLASSES[cls].label}. ${text}`,
      });
      if (serious) { setPaused(true); setThinking(false); play('rate'); return; }
      void foeTurn();
    } catch (e) {
      if (!stale(epoch) && !signal.aborted) void foeTurn();
      void e;
    }
  };

  const takeBack = () => {
    const l = live.current;
    if (over || !l.plies.length) return;
    const turnNow = posFromFen(fenNow()).turn;
    const n = turnNow === me ? 2 : 1;
    if (l.plies.length < n) return;
    l.plies = l.plies.slice(0, -n);
    l.backs++;
    setPlies(l.plies);
    setIdx(l.plies.length - 1);
    setMarks((m) => Object.fromEntries(Object.entries(m).filter(([k]) => Number(k) < l.plies.length)));
    setPaused(false);
    setBubble({ mood: 'content', text: coach ? 'On reprend. Regarde les échecs, les prises et les menaces avant de choisir.' : 'D’accord, je recule.' });
    persist();
    void myTurn();
  };

  const askHint = async () => {
    if (over || thinking) return;
    const fen = fenNow();
    const e = await evalAt(fen, 260_000, 3).catch(() => undefined);
    if (!e || fen !== fenNow() || !e.lines[0].pv[0]) return;
    live.current.hints++;
    const level = Math.min(2, hint + 1);
    setHint(level);
    const h = hintFor(fen, e.lines[0].pv[0], e.lines[0].score);
    setBubble(level === 1
      ? { mood: 'pensif', badge: 'Indice', text: h.text }
      : { mood: 'content', badge: 'Le meilleur coup', text: `${showSan(playUci(posFromFen(fen), e.lines[0].pv[0])!.ply.san)}. Essaie de voir pourquoi avant de le jouer.` });
  };

  useEffect(() => {
    void loadBook().then((b) => { book.current = b; }, () => undefined);
    if (!bot?.engine) void loadMaia().catch(() => undefined);
    if (posFromFen(fenNow()).turn === me) void myTurn(); else void foeTurn();
    return () => { live.current.epoch++; abort.current?.abort(); hush(); };
  }, []);

  useEffect(() => { if (coach) say(bubble.voice ?? bubble.text); }, [bubble]);

  useInterval(() => {
    const k = live.current.clock;
    if (!k || live.current.plies.length < 2) return;
    const c = posFromFen(fenNow()).turn;
    if (k[c] - (Date.now() - live.current.turnAt) <= 0) {
      const w = other(c);
      const lone = posFromFen(fenNow()).hasInsufficientMaterial(w);
      finish(lone ? '1/2-1/2' : w === 'white' ? '1-0' : '0-1', lone ? 'temps écoulé contre matériel insuffisant' : 'temps écoulé');
    }
    tick((n) => n + 1);
  }, init.clock && !over ? 100 : null);

  const atEnd = idx === plies.length - 1;
  const fen = idx < 0 ? init.startFen : plies[idx].fen;
  const toMove = posFromFen(fenNow()).turn;
  const best = ev?.fen === fen ? ev.e : undefined;
  const arrows: Arrow[] = [];
  if (atEnd && !over && toMove === me) {
    if (st.suggestions && best) best.lines.slice(0, 3).forEach((l, i) => l.pv[0] && arrows.push({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), brush: i ? 'idee' : 'bon', width: 11 - i * 3 }));
    else if (hint === 2 && best) arrows.push({ from: best.lines[0].pv[0].slice(0, 2), to: best.lines[0].pv[0].slice(2, 4), brush: 'bon' });
    if (threat && st.threats) arrows.push({ ...threat, brush: 'menace' });
  }
  const tint: Record<string, string> = hint === 1 && best && atEnd ? { [best.lines[0].pv[0].slice(0, 2)]: 'indice' } : {};
  const clockOf = (c: Color) => {
    const k = live.current.clock;
    if (!k) return undefined;
    const run = !over && toMove === c && plies.length >= 2;
    return fmt(k[c] - (run ? Date.now() - live.current.turnAt : 0));
  };
  const classes = useMemo(() => plies.map((_, i) => marks[i]), [plies, marks]);
  const loadingMaia = maia.status === 'chargement' && thinking;
  const shown = loadingMaia
    ? { mood: 'pensif' as Mood, badge: 'Ton adversaire arrive', text: `Je télécharge Maia, qui joue comme un humain : ${Math.round(maia.progress * 100)} % de 46 Mo. C’est une seule fois.` }
    : bubble;

  return (
    <div className="page">
      <Header title={coach ? 'Avec le coach' : foeName} parent="/jouer" actions={<IconButton label="Options" onClick={() => setMenu(true)}><Settings2 size={22} /></IconButton>} />
      <div className="stage game">
        <div className="stage-main">
          {coach
            ? <Coach compact mood={shown.mood} badge={shown.badge}>{shown.text}</Coach>
            : <div className="coach compact"><BotFace bot={bot!} size={46} /><div className="bubble">{shown.badge && <div className="bubble-head">{shown.badge}</div>}<div className="bubble-text">{shown.text}</div></div></div>}
          <PlayerBar name={foeName} elo={init.elo} color={foe} active={!over && toMove === foe} captured={<Taken fen={fen} by={foe} />} clock={clockOf(foe)} />
          {st.evalBar && coach && <EvalBar score={best?.lines[0].score ?? ev?.e.lines[0].score} side={me} />}
          <Board
            fen={fen} side={me} last={plies[idx]?.uci} play={!over && atEnd && !paused && toMove === me && !thinking ? me : null} onMove={onMove}
            arrows={arrows} tint={tint} mark={marks[idx] && coach ? { square: plies[idx].uci.slice(2, 4), cls: marks[idx] } : undefined}
          />
          <PlayerBar name={profile.pseudo ?? 'Toi'} color={me} active={!over && toMove === me} captured={<Taken fen={fen} by={me} />} clock={clockOf(me)} />
        </div>
        <div className="stage-side">
          <Moves plies={plies} first={plyColor(init.startFen, 0)} idx={idx} onSelect={setIdx} classes={coach ? classes : undefined} />
          <div className="bottom">
            {over ? (
              <>
                {over.savedId && <Button kind="go" big wide icon={<BarChart3 size={21} />} onClick={() => go(`/partie/${over.savedId}`)}>Voir le bilan</Button>}
                <Button wide icon={<RotateCcw size={19} />} onClick={() => go('/jouer')}>Nouvelle partie</Button>
              </>
            ) : paused ? (
              <div className="btns">
                <Button onClick={() => void foeTurn()}>Garder mon coup</Button>
                <Button kind="go" icon={<Undo2 size={19} />} onClick={takeBack}>Reprendre</Button>
              </div>
            ) : (
              <div className="btns">
                <Button icon={<Undo2 size={19} />} disabled={plies.length < (toMove === me ? 2 : 1)} onClick={takeBack}>Reprendre</Button>
                {coach && <Button icon={<Lightbulb size={19} />} disabled={toMove !== me || thinking || hint >= 2} onClick={askHint}>{hint === 1 ? 'Le coup' : 'Indice'}</Button>}
                {!coach && <Button icon={<Flag size={19} />} onClick={() => setMenu(true)}>Abandonner</Button>}
              </div>
            )}
          </div>
        </div>
      </div>
      {menu && (
        <Sheet title="Options" onClose={() => setMenu(false)}>
          {coach && (
            <div className="list">
              <Toggle label="Barre d’évaluation" sub="Montre qui a l’avantage" on={st.evalBar} onChange={(v) => void set({ evalBar: v })} />
              <Toggle label="Flèches de suggestion" sub="Les trois meilleurs coups, en tout temps" on={st.suggestions} onChange={(v) => void set({ suggestions: v })} />
              <Toggle label="Alertes de menace" sub="Une flèche rouge sur ce que prépare ton adversaire" on={st.threats} onChange={(v) => void set({ threats: v })} />
              <Toggle label="Voix du coach" on={st.voice} onChange={(v) => { void set({ voice: v }); if (!v) hush(); }} />
            </div>
          )}
          {!over && <Button kind="danger" wide icon={<Flag size={19} />} onClick={() => { setMenu(false); finish(me === 'white' ? '0-1' : '1-0', 'abandon'); }}>Abandonner la partie</Button>}
        </Sheet>
      )}
    </div>
  );
}
