import { useMemo, useState } from 'react';
import { CalendarCheck, Flame, RotateCcw, SlidersHorizontal, Swords, Timer, Trophy } from 'lucide-react';
import { Button, Card, Page, Row, Sheet } from '../components/ui';
import type { RunMode } from '../lib/db/types';
import { useRows } from '../lib/hooks';
import { dayNumber } from '../lib/puzzles/load';
import { THEMES, type Theme } from '../lib/puzzles/themes';
import { go } from '../lib/router';
import { isDue } from '../lib/srs';
import { useApp } from '../lib/state';

export function PuzzleHub() {
  const p = useApp((s) => s.profile.puzzle);
  const runs = useRows('runs');
  const cards = useRows('cards');
  const attempts = useRows('attempts');
  const [custom, setCustom] = useState(false);
  const best = (m: RunMode) => Math.max(0, ...(runs ?? []).filter((r) => r.mode === m).map((r) => r.score));
  const due = cards?.filter((c) => c.kind === 'erreur' && isDue(c)).length ?? 0;
  const daily = attempts?.find((a) => a.id === `jour-${dayNumber()}`);
  const rush = (['rush3', 'rush5', 'survie'] as const).map((m) => ({ m, best: best(m) }));
  return (
    <Page title="Problèmes">
      <Card className="hero rated">
        <span className="row-main"><small>Ton classement</small><b className="huge num">{Math.round(p.rating)}</b><small>Record : {Math.round(p.peak)}</small></span>
        <Button kind="go" big onClick={() => go('/puzzles/classe')}>Résoudre</Button>
      </Card>
      <div className="list">
        <Row icon={<RotateCcw size={27} color="var(--brick)" />} title="Tes erreurs à rejouer" sub={due ? 'Des positions de tes propres parties' : 'Analyse tes parties pour en créer'} end={due || undefined} to="/puzzles/erreurs" />
        <Row icon={<CalendarCheck size={27} color="var(--gold)" />} title="Problème du jour" sub={daily ? (daily.ok ? 'Réussi !' : 'Raté, tu peux le revoir') : 'Un nouveau chaque jour'} to="/puzzles/jour" />
        <Row icon={<SlidersHorizontal size={27} color="#7fa8d6" />} title="À la carte" sub="Choisis un thème et un niveau" onClick={() => setCustom(true)} />
      </div>
      <div className="sect"><h2>Contre la montre</h2><small>Trois erreurs et c’est fini</small></div>
      <div className="trio">
        {rush.map(({ m, best: b }) => (
          <Card key={m} onClick={() => go(`/puzzles/rush/${m}`)}>
            {m === 'survie' ? <Flame size={28} color="#e8854a" /> : <Timer size={28} color="#e8b931" />}
            <b>{m === 'rush3' ? '3 min' : m === 'rush5' ? '5 min' : 'Survie'}</b>
            <small><Trophy size={13} /> {b}</small>
          </Card>
        ))}
      </div>
      <Card onClick={() => go('/puzzles/battle')} className="hero"><Swords size={34} color="#d9744a" /><span className="row-main"><b>Duel</b><small>Trois minutes, le même parcours que ton adversaire. Record : {best('battle')}</small></span></Card>
      {custom && <Custom onClose={() => setCustom(false)} />}
    </Page>
  );
}

const LEVELS = [{ d: -400, label: 'Très facile' }, { d: -200, label: 'Facile' }, { d: 0, label: 'Mon niveau' }, { d: 200, label: 'Difficile' }, { d: 450, label: 'Très difficile' }];
export function Custom({ onClose, initial = [] }: { onClose: () => void; initial?: string[] }) {
  const rating = useApp((s) => s.profile.puzzle.rating);
  const [on, setOn] = useState<string[]>(initial);
  const [lvl, setLvl] = useState(0);
  const groups = useMemo(() => {
    const g = new Map<Theme['group'], string[]>();
    Object.entries(THEMES).forEach(([k, t]) => g.set(t.group, [...(g.get(t.group) ?? []), k]));
    return [...g].filter(([k]) => k !== 'Longueur' && k !== 'Objectifs');
  }, []);
  const mid = rating + lvl;
  return (
    <Sheet title="À la carte" onClose={onClose}>
      <div className="chips">{LEVELS.map((l) => <button key={l.d} type="button" className={lvl === l.d ? 'on' : ''} aria-pressed={lvl === l.d} onClick={() => setLvl(l.d)}>{l.label}</button>)}</div>
      {groups.map(([name, keys]) => (
        <div key={name}><h3>{name}</h3>
          <div className="chips">{keys.map((k) => <button key={k} type="button" className={on.includes(k) ? 'on' : ''} aria-pressed={on.includes(k)} onClick={() => setOn(on.includes(k) ? on.filter((x) => x !== k) : [...on, k])}>{THEMES[k].label}</button>)}</div>
        </div>
      ))}
      <div className="stick"><Button kind="go" big wide onClick={() => go(`/puzzles/perso?themes=${(on.length ? on : ['middlegame', 'endgame', 'opening']).join(',')}&min=${Math.round(mid - 150)}&max=${Math.round(mid + 150)}`)}>
        {on.length ? `Commencer (${on.length} thème${on.length > 1 ? 's' : ''})` : 'Commencer, tous thèmes'}
      </Button></div>
    </Sheet>
  );
}
