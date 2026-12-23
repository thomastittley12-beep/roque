import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Lightbulb } from 'lucide-react';
import { INITIAL_FEN, plyColor, posFromFen, legalMove } from '../lib/chess/core';
import { ideas } from '../lib/chess/explain';
import { Teller, cap, showSan } from '../lib/chess/french';
import { saveLine, type Line } from '../lib/lines';
import { moveSound, play } from '../lib/sound';
import { until } from '../lib/format';
import { Board, type Arrow } from './Board';
import { Moves } from './game';
import { Button, Coach, Empty, Header } from './ui';
import { useRow } from '../lib/hooks';

/** `montre` : une flèche guide chaque coup. `memoire` : à toi de t'en souvenir. */
type Stage = 'montre' | 'memoire' | 'fini';

export function LineTrainer({ lines, learn, onEnd }: { lines: Line[]; learn: boolean; onEnd: () => void }) {
  const [n, setN] = useState(0);
  const line = lines[n];
  if (!line) {
    return (
      <div className="page"><Header title="Ouvertures" onBack={onEnd} />
        <Empty mood="fier" title={learn ? 'Ligne apprise !' : 'Révision terminée !'} action={<Button kind="go" onClick={onEnd}>Terminé</Button>}>Elle reviendra au bon moment, juste avant que tu l’oublies.</Empty>
      </div>
    );
  }
  return <One key={line.id + n} line={line} learn={learn} title={lines.length > 1 ? `${n + 1} sur ${lines.length}` : line.name} onNext={() => setN(n + 1)} last={n === lines.length - 1} onEnd={onEnd} />;
}

function One({ line, learn, title, onNext, onEnd, last }: { line: Line; learn: boolean; title: string; onNext: () => void; onEnd: () => void; last: boolean }) {
  const { plies, me } = line;
  const [stage, setStage] = useState<Stage>(learn ? 'montre' : 'memoire');
  const [i, setI] = useState(-1);
  const [miss, setMiss] = useState(0);
  const [help, setHelp] = useState(0);
  const [bad, setBad] = useState<{ fen: string; uci: string }>();
  const total = useRef(0);
  const { row } = useRow('cards', line.id);
  const fen = i < 0 ? INITIAL_FEN : plies[i].fen;
  const next = plies[i + 1];
  const mine = !!next && plyColor(INITIAL_FEN, i + 1) === me;

  useEffect(() => {
    if (!next || mine || bad) return;
    const t = setTimeout(() => { play(moveSound(next.san)); setI(i + 1); }, i < 0 ? 600 : 480);
    return () => clearTimeout(t);
  }, [i, stage, bad]);

  useEffect(() => {
    if (next) return;
    const t = setTimeout(() => {
      if (stage === 'montre') { setStage('memoire'); setI(-1); setHelp(0); setMiss(0); } else if (stage === 'memoire') {
        setStage('fini');
        play('bon');
        void saveLine(line, total.current === 0 ? 'ok' : total.current <= 2 ? 'lent' : 'rate');
      }
    }, stage === 'montre' ? 1300 : 350);
    return () => clearTimeout(t);
  }, [next, stage]);

  /** Pourquoi ce coup, tiré de la position elle-même. */
  const reason = useMemo(() => {
    if (!next) return '';
    const pos = posFromFen(fen);
    const m = legalMove(pos, next.uci);
    const x = m && ideas(pos, m, { recapture: i >= 0 && plies[i].uci.slice(2, 4) === next.uci.slice(2, 4) })[0];
    return x ? `Tu ${x.say(new Teller({ mine: true, p: 2 }))}.` : '';
  }, [i, line.id]);

  const onMove = (uci: string) => {
    if (!next) return;
    if (uci === next.uci) { play(moveSound(next.san)); setI(i + 1); setMiss(0); setHelp(0); return; }
    play('rate');
    total.current++;
    setMiss(miss + 1);
    setHelp(Math.min(2, miss + 1));
    setBad({ fen, uci });
    setTimeout(() => setBad(undefined), 500);
  };
  const guide = mine && next && (stage === 'montre' || help === 2);
  const arrows: Arrow[] = guide ? [{ from: next.uci.slice(0, 2), to: next.uci.slice(2, 4), brush: 'bon' }] : [];
  const badge = stage === 'fini' ? (total.current ? 'Ligne terminée' : 'Sans faute !') : bad ? <span className="no">Pas ce coup-là</span> : guide ? `Joue ${showSan(next.san)}` : stage === 'montre' ? 'Regarde la suite' : mine ? 'De mémoire' : 'Et maintenant…';
  const text = stage === 'fini'
    ? <>{line.why} {row && <small>À revoir {until(row.srs.due)}.</small>}</>
    : guide ? cap(reason || 'C’est le coup à retenir.') : stage === 'montre' && !next ? 'Maintenant, la même chose sans les flèches.' : mine ? (help === 1 ? 'La pièce à jouer est en bleu.' : 'Quel est ton coup ?') : 'Ton adversaire joue.';
  return (
    <div className="page">
      <Header title={title} onBack={onEnd} />
      <div className="stage">
        <div className="stage-main">
          <Coach compact mood={stage === 'fini' ? 'fier' : bad ? 'inquiet' : mine ? 'pensif' : 'content'} badge={badge}>{text}</Coach>
          <Board fen={fen} last={plies[i]?.uci} side={me} play={mine && stage !== 'fini' && !bad ? me : null} rev={miss} onMove={onMove} arrows={arrows} tint={help === 1 && mine ? { [next.uci.slice(0, 2)]: 'indice' } : undefined} />
        </div>
        <div className="stage-side">
          <Moves plies={plies.slice(0, i + 1)} idx={i} onSelect={() => undefined} />
          <div className="bottom">
            {stage === 'fini'
              ? <div className="btns"><Button onClick={() => { total.current = 0; setStage('memoire'); setI(-1); setMiss(0); setHelp(0); }}>Refaire</Button><Button kind="go" icon={<ArrowRight size={19} />} onClick={last ? onEnd : onNext}>{last ? 'Terminé' : 'Ligne suivante'}</Button></div>
              : stage === 'memoire' && <div className="btns"><Button icon={<Lightbulb size={19} />} disabled={!mine || help >= 2} onClick={() => { total.current++; setHelp(help + 1); }}>{help ? 'Montrer le coup' : 'Indice'}</Button></div>}
          </div>
        </div>
      </div>
    </div>
  );
}
