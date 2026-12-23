import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Eye, Lightbulb, RotateCcw, Swords } from 'lucide-react';
import { Board, type Arrow } from '../components/Board';
import { Spar } from '../components/Spar';
import { Button, Coach, Empty, Header } from '../components/ui';
import { playUci, posFromFen } from '../lib/chess/core';
import { hintFor, withoutAnswer } from '../lib/chess/explain';
import { showSan } from '../lib/chess/french';
import { all, put } from '../lib/db/local';
import type { CardRow } from '../lib/db/types';
import { stockfish } from '../lib/engine/stockfish';
import { expected } from '../lib/review/score';
import type { PosEval } from '../lib/review/classify';
import type { Cls } from '../lib/review/classes';
import { go, useRoute } from '../lib/router';
import { moveSound, play } from '../lib/sound';
import { isDue, review } from '../lib/srs';

type St = 'joue' | 'verifie' | 'juste' | 'rate' | 'montre';

export function Mistakes() {
  const { query } = useRoute();
  const only = query.get('partie');
  const [deck, setDeck] = useState<CardRow[]>();
  const [i, setI] = useState(0);
  const [st, setSt] = useState<St>('joue');
  const [view, setView] = useState<{ fen: string; last?: string; mark?: { square: string; cls: Cls } }>();
  const [hint, setHint] = useState(0);
  const [text, setText] = useState('');
  const [score, setScore] = useState(0);
  const [spar, setSpar] = useState(false);
  const base = useRef<Promise<PosEval>>(undefined);
  const graded = useRef(false);
  const card = deck?.[i];

  useEffect(() => {
    void all('cards').then((cs) => {
      const mine = cs.filter((c) => c.kind === 'erreur' && (only ? c.info.gameId === only : isDue(c)));
      setDeck(only ? mine.sort((a, b) => (a.info.ply ?? 0) - (b.info.ply ?? 0)) : mine.sort((a, b) => a.srs.due - b.srs.due).slice(0, 20));
    });
  }, [only]);

  const setup = useCallback((c: CardRow) => {
    setSt('joue'); setHint(0); setText(''); graded.current = false;
    setView({ fen: c.fen, last: c.info.prev });
    base.current = stockfish().search(c.fen, { nodes: 220_000, multipv: 1 });
    base.current.catch(() => undefined);
  }, []);
  useEffect(() => { if (card) setup(card); }, [card?.id]);

  const me = useMemo(() => (card ? posFromFen(card.fen).turn : 'white'), [card?.id]);
  if (!deck) return <div className="page" />;
  if (!deck.length || !card || !view) {
    const done = deck.length > 0;
    return (
      <div className="page"><Header title="Tes erreurs" parent="/puzzles" />
        <Empty mood={done ? 'fier' : 'content'} title={done ? `${score} sur ${deck.length} du premier coup` : only ? 'Aucune erreur à rejouer ici' : 'Rien à revoir pour l’instant'}
          action={<Button kind="go" onClick={() => go(done ? '/puzzles' : '/parties')}>{done ? 'Terminé' : 'Analyser une partie'}</Button>}>
          {done ? 'Celles que tu as ratées reviendront bientôt. Les autres, plus tard.' : 'Quand tu analyses une partie, tes erreurs deviennent des exercices. Elles reviennent au bon moment pour que tu les retiennes.'}
        </Empty>
      </div>
    );
  }

  const grade = async (o: 'ok' | 'lent' | 'rate') => {
    if (graded.current) return;
    graded.current = true;
    if (o === 'ok') setScore((s) => s + 1);
    await put('cards', { ...card, srs: review(card.srs, o) });
  };
  const win = (san: string, exact: boolean) => {
    play('bon'); setSt('juste');
    setText(`${exact ? `${showSan(san)}, c’est le meilleur coup.` : `${showSan(san)} marche aussi.`} ${card.info.played ? `Dans ta partie, tu avais joué ${showSan(playUci(posFromFen(card.fen), card.info.played)!.ply.san)}.` : ''}`);
    void grade(hint ? 'lent' : 'ok');
  };
  const onMove = async (uci: string) => {
    const r = playUci(posFromFen(card.fen), uci);
    if (!r) return;
    play(moveSound(r.ply.san));
    const square = uci.slice(2, 4);
    if (card.solution.includes(uci)) { setView({ fen: r.ply.fen, last: uci, mark: { square, cls: 'meilleur' } }); win(r.ply.san, true); return; }
    setSt('verifie'); setView({ fen: r.ply.fen, last: uci });
    const ok = await (async () => {
      if (r.pos.isCheckmate()) return true;
      if (uci === card.info.played) return false;
      try {
        const [b, a] = await Promise.all([base.current!, stockfish().search(r.ply.fen, { nodes: 180_000 })]);
        return expected(b.lines[0].score, me) - expected(a.lines[0].score, me) <= 0.03;
      } catch { return false; }
    })();
    setView({ fen: r.ply.fen, last: uci, mark: { square, cls: ok ? 'excellent' : 'manque' } });
    if (ok) { win(r.ply.san, false); return; }
    play('rate'); setSt('rate');
    setText(uci === card.info.played ? `C’est le coup de ta partie. ${withoutAnswer(card.info.text ?? '', card.fen, card.solution[0], 'Un autre coup était bien plus fort.')}` : 'Pas encore. Regarde les échecs, les prises et les menaces.');
    void grade('rate');
  };
  const best = card.solution[0];
  const show = () => {
    const r = playUci(posFromFen(card.fen), best)!;
    setSt('montre'); setView({ fen: r.ply.fen, last: best, mark: { square: best.slice(2, 4), cls: 'meilleur' } });
    setText(card.info.text ?? ''); play(moveSound(r.ply.san)); void grade('rate');
  };
  // Le meilleur coup vu en jouant la position compte comme un indice.
  if (spar) {
    return (
      <Spar fen={card.fen} me={me} last={card.info.prev} mine={card.info.played} best={best} shown={st === 'juste' || st === 'montre' || hint === 2}
        onClose={(seen) => { setSpar(false); if (seen && st !== 'juste' && st !== 'montre') { setHint(2); setSt('joue'); setView({ fen: card.fen, last: card.info.prev }); } }} />
    );
  }
  const arrows: Arrow[] = hint === 2 && st === 'joue' ? [{ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'bon' }] : [];
  return (
    <div className="page">
      <Header title={<span className="num">Erreur {i + 1} sur {deck.length}</span>} parent="/puzzles" />
      <div className="stage redo">
        <div className="stage-main">
          <Coach compact mood={st === 'juste' ? 'fier' : st === 'rate' ? 'inquiet' : 'pensif'} badge={st === 'juste' ? <span className="ok">Trouvé !</span> : st === 'rate' ? <span className="no">Pas ce coup-là</span> : st === 'montre' ? 'La solution' : 'Une position de ta partie'}>
            {st === 'joue' ? (hint ? hintFor(card.fen, best).text : 'Ici, ton coup t’avait coûté cher. Que joues-tu cette fois ?') : st === 'verifie' ? 'Voyons voir…' : text}
          </Coach>
          <Board fen={view.fen} last={view.last} mark={view.mark} side={me} play={st === 'joue' ? me : null} onMove={onMove} arrows={arrows} tint={hint === 1 && st === 'joue' ? { [best.slice(0, 2)]: 'indice' } : undefined} />
        </div>
        <div className="stage-side">
          <div className="bottom">
            <Button wide icon={<Swords size={19} />} disabled={st === 'verifie'} onClick={() => setSpar(true)}>Jouer la position</Button>
            {st === 'joue' && <div className="btns"><Button icon={<Lightbulb size={19} />} disabled={hint >= 2} onClick={() => setHint(hint + 1)}>{hint ? 'Montrer le coup' : 'Indice'}</Button></div>}
            {st === 'rate' && <div className="btns"><Button icon={<RotateCcw size={19} />} onClick={() => { setSt('joue'); setView({ fen: card.fen, last: card.info.prev }); }}>Réessayer</Button><Button icon={<Eye size={19} />} onClick={show}>Solution</Button></div>}
            {(st === 'juste' || st === 'montre') && <div className="btns">
              {card.info.gameId && <Button icon={<BookOpen size={19} />} onClick={() => go(`/partie/${card.info.gameId}/coups?c=${card.info.ply}`)}>La partie</Button>}
              <Button kind="go" icon={<ArrowRight size={19} />} onClick={() => setI(i + 1)}>Suivant</Button>
            </div>}
          </div>
        </div>
      </div>
    </div>
  );
}
