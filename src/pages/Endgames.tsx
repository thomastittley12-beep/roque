import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Lightbulb, RotateCcw, Undo2 } from 'lucide-react';
import { Board, MiniBoard, type Arrow } from '../components/Board';
import { Moves } from '../components/game';
import { Button, Coach, Header, Page } from '../components/ui';
import type { Mood } from '../components/Mascot';
import { ENDGAMES, type Endgame } from '../data/endgames';
import { epdOfFen, gameEnd, other, playUci, posFromFen, type Ply } from '../lib/chess/core';
import { hintFor } from '../lib/chess/explain';
import { counts, balance } from '../lib/chess/tactics';
import { put } from '../lib/db/local';
import { stockfish } from '../lib/engine/stockfish';
import { useRows } from '../lib/hooks';
import { expected, isMate, type Score } from '../lib/review/score';
import { go } from '../lib/router';
import { moveSound, play } from '../lib/sound';

const HOLD = 25;

export function Endgames({ id }: { id?: string }) {
  const runs = useRows('runs');
  const done = new Set((runs ?? []).filter((r) => r.mode === 'finale' && r.score > 0).map((r) => r.detail.id));
  const e = ENDGAMES.find((x) => x.id === id);
  if (e) return <Play key={e.id} e={e} />;
  return (
    <Page title="Finales" parent="/entrainer">
      {(['Mats de base', 'Finales de pions', 'Finales de pièces', 'À savoir annuler'] as const).map((g) => (
        <div key={g} className="stack">
          <div className="sect"><h2>{g}</h2></div>
          <div className="courses">
            {ENDGAMES.filter((x) => x.group === g).map((x) => (
              <button key={x.id} type="button" className="card tap course" onClick={() => go(`/finales/${x.id}`)}>
                <MiniBoard fen={x.fen} side={x.me} />
                <span className="row-main"><b>{x.title}</b><small>{done.has(x.id) ? <><Check size={14} strokeWidth={3} color="var(--ok)" /> Réussie</> : ['Facile', 'Moyen', 'Exigeant'][x.level - 1]}</small></span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </Page>
  );
}

type St = 'joue' | 'pense' | 'rate' | 'gagne';
function Play({ e }: { e: Endgame }) {
  const [plies, setPlies] = useState<Ply[]>([]);
  const [st, setSt] = useState<St>('joue');
  const [hint, setHint] = useState<{ text: string; from: string; to: string; level: 1 | 2 }>();
  const [say, setSay] = useState<{ mood: Mood; badge: string; text: string }>({ mood: 'content', badge: e.goal === 'gagner' ? 'Gagne cette finale' : 'Tiens la nulle', text: e.idea });
  const clean = useRef(true);
  const ctl = useRef<AbortController>(undefined);
  useEffect(() => { const c = new AbortController(); ctl.current = c; return () => c.abort(); }, []);
  const next = ENDGAMES[ENDGAMES.indexOf(e) + 1];
  const last = plies.at(-1);
  const fen = last?.fen ?? e.fen;
  const mine = plies.filter((_, i) => i % 2 === 0).length;

  const succeed = (text: string) => {
    setSt('gagne'); play('bon');
    setSay({ mood: 'fier', badge: e.goal === 'gagner' ? 'Gagné !' : 'Nulle sauvée !', text });
    void put('runs', { id: crypto.randomUUID(), mode: 'finale', score: clean.current ? 2 : 1, at: Date.now(), detail: { id: e.id, coups: mine } });
  };
  const over = (list: Ply[]): boolean => {
    const f = list.at(-1)!.fen;
    const end = gameEnd(posFromFen(f), [epdOfFen(e.fen), ...list.map((p) => epdOfFen(p.fen))]);
    if (!end) return false;
    const good = e.goal === 'annuler' ? !end.winner || end.winner === e.me : end.winner === e.me;
    const why = { mat: 'Échec et mat.', pat: 'Pat : le roi n’a plus aucun coup.', materiel: 'Il ne reste plus assez de pièces pour mater.', repetition: 'Même position trois fois : c’est nulle.', '50coups': 'Cinquante coups sans progrès : c’est nulle.' }[end.reason];
    if (good) succeed(why); else { setSt('rate'); play('rate'); setSay({ mood: 'inquiet', badge: end.reason === 'pat' ? 'Aïe, pat !' : 'Raté', text: `${why} Reprends et cherche un autre chemin.` }); }
    return true;
  };
  /** Une finale de pions s'arrête quand la dame est là et que le mat n'est plus qu'une formalité. */
  const settled = (f: string, s: Score): boolean => {
    if (e.goal !== 'gagner' || e.group === 'Mats de base' || !isMate(s) || expected(s, e.me) < 1) return false;
    const b = posFromFen(f).board;
    return counts(b, e.me).queen > 0 && counts(b, other(e.me)).queen === 0 && balance(b, e.me) >= 5 && counts(b, other(e.me)).pawn === 0;
  };

  const onMove = async (uci: string) => {
    if (st !== 'joue') return;
    const r = playUci(posFromFen(fen), uci);
    if (!r) return;
    const list = [...plies, r.ply];
    setPlies(list); setHint(undefined); play(moveSound(r.ply.san));
    if (over(list)) return;
    setSt('pense');
    try {
      const a = await stockfish().search(r.ply.fen, { movetime: 450, signal: ctl.current?.signal });
      const s = a.lines[0].score;
      const x = expected(s, e.me);
      // Deux fous contre un roi ne valent que +3 pour le petit réseau, alors que c'est gagné : le seuil reste bas.
      const slipped = e.goal === 'gagner' ? x < 0.62 : x < 0.22;
      if (slipped) {
        clean.current = false;
        setSt('rate'); play('rate');
        setSay({ mood: 'inquiet', badge: 'Ça t’échappe', text: e.goal === 'gagner' ? 'Après ce coup, la position est nulle. Reprends, et repense à l’idée.' : 'Après ce coup, ton adversaire gagne. Reprends, et repense à l’idée.' });
        return;
      }
      if (settled(r.ply.fen, s)) { succeed('Ta dame est là et plus rien ne peut l’arrêter. Il ne reste qu’à mater.'); return; }
      const reply = playUci(posFromFen(r.ply.fen), a.lines[0].pv[0])!;
      const after = [...list, reply.ply];
      setPlies(after); play(moveSound(reply.ply.san));
      if (over(after)) return;
      if (e.goal === 'annuler' && after.length >= HOLD * 2) { succeed(`Tu as tenu ${HOLD} coups sans faiblir. C’est nulle.`); return; }
      setSt('joue');
    } catch { if (!ctl.current?.signal.aborted) setSt('joue'); }
  };
  const undo = () => {
    // On revient juste avant ton dernier coup.
    const n = plies.length % 2 === 1 ? 1 : 2;
    setPlies(plies.slice(0, -n)); setSt('joue'); setHint(undefined);
    setSay({ mood: 'pensif', badge: 'On reprend', text: e.idea });
  };
  const askHint = async () => {
    clean.current = false;
    if (hint) { setHint({ ...hint, level: 2 }); return; }
    const a = await stockfish().search(fen, { movetime: 700, signal: ctl.current?.signal }).catch(() => undefined);
    const u = a?.lines[0].pv[0];
    if (u) setHint({ text: hintFor(fen, u, a.lines[0].score).text, from: u.slice(0, 2), to: u.slice(2, 4), level: 1 });
  };
  const arrows: Arrow[] = hint?.level === 2 ? [{ from: hint.from, to: hint.to, brush: 'bon' }] : [];
  return (
    <div className="page">
      <Header title={e.title} parent="/finales" />
      <div className="stage">
        <div className="stage-main">
          <Coach mood={say.mood} badge={say.badge}>{hint && st === 'joue' ? hint.text : say.text}</Coach>
          <Board fen={fen} last={last?.uci} side={e.me} play={st === 'joue' ? e.me : null} onMove={onMove} arrows={arrows} tint={hint?.level === 1 ? { [hint.from]: 'indice' } : undefined} />
        </div>
        <div className="stage-side">
          <Moves plies={plies} first={e.me} idx={plies.length - 1} onSelect={() => undefined} />
          <div className="bottom">
            {st === 'gagne' ? (
              <div className="btns"><Button icon={<RotateCcw size={19} />} onClick={() => { clean.current = true; setPlies([]); setSt('joue'); setSay({ mood: 'content', badge: 'Encore une fois', text: e.idea }); }}>Refaire</Button>
                <Button kind="go" icon={<ArrowRight size={19} />} onClick={() => go(next ? `/finales/${next.id}` : '/finales', true)}>{next ? 'Suivante' : 'Terminé'}</Button></div>
            ) : (
              <div className="btns">
                <Button kind={st === 'rate' ? 'go' : 'plain'} icon={<Undo2 size={19} />} disabled={!plies.length || st === 'pense'} onClick={undo}>Reprendre</Button>
                {st !== 'rate' && <Button icon={<Lightbulb size={19} />} disabled={st !== 'joue' || hint?.level === 2} onClick={() => void askHint()}>{hint ? 'Montrer le coup' : 'Indice'}</Button>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
