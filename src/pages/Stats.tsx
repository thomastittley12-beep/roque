import { useMemo, useState } from 'react';
import { ClsIcon } from '../components/clsIcon';
import { Bars, LineChart } from '../components/charts';
import { Button, Coach, Empty, Page, Segmented } from '../components/ui';
import { ago, dec, plural } from '../lib/format';
import { useRows } from '../lib/hooks';
import { mainThemes, themeLabel } from '../lib/puzzles/themes';
import { CLASSES, ORDER } from '../lib/review/classes';
import { TAGS } from '../lib/review/tags';
import { go } from '../lib/router';
import { ratingCurve, smooth, statsOf, themeRates } from '../lib/stats';
import { useApp } from '../lib/state';

type Tab = 'parties' | 'problemes';
const PHASE = { ouverture: 'Ouverture', milieu: 'Milieu de partie', finale: 'Finale' };

export function Stats() {
  const [tab, setTab] = useState<Tab>('parties');
  return (
    <Page title="Tes stats" parent="/">
      <Segmented label="Sujet" value={tab} onChange={setTab} options={[{ value: 'parties', label: 'Parties' }, { value: 'problemes', label: 'Problèmes' }]} />
      {tab === 'parties' ? <GamesStats /> : <PuzzleStats />}
    </Page>
  );
}

function GamesStats() {
  const games = useRows('games');
  const rating = useApp((s) => s.profile.puzzle.rating);
  const [span, setSpan] = useState(0);
  const s = useMemo(() => {
    const ok = (games ?? []).filter((g) => g.me && g.summary).sort((a, b) => b.playedAt - a.playedAt);
    return statsOf(span ? ok.slice(0, span) : ok);
  }, [games, span]);
  if (!games) return null;
  const todo = games.filter((g) => g.me && !g.summary).length;
  if (s.n < 2) {
    return (
      <Empty mood="pensif" title="Il me faut quelques parties" action={<Button kind="go" onClick={() => go('/parties')}>{todo ? 'Analyser mes parties' : 'Importer mes parties'}</Button>}>
        Dès que deux parties sont analysées, je te montre d’où viennent tes erreurs et ce qui progresse.
      </Empty>
    );
  }
  const trend = smooth(s.accuracy.map((a) => a.value));
  const top = s.tags[0];
  const worst = s.phases.filter((p) => p.moves >= 10).sort((a, b) => b.loss - a.loss)[0];
  return (
    <>
      <Segmented label="Période" value={span} onChange={setSpan} options={[{ value: 10, label: '10 dernières' }, { value: 30, label: '30 dernières' }, { value: 0, label: 'Toutes' }]} />
      {top && (
        <Coach mood="content" badge={`Ta priorité : ${TAGS[top.tag].label.toLowerCase()}`}>
          {plural(top.n, 'erreur vient', 'erreurs viennent')} de là. {worst && `Ta phase la plus fragile : ${PHASE[worst.phase].toLowerCase()}.`}
          <div className="bubble-act"><button type="button" onClick={() => go(`/puzzles/perso?themes=${TAGS[top.tag].theme}&min=${Math.round(rating - 250)}&max=${Math.round(rating + 150)}`)}>M’entraîner là-dessus</button></div>
        </Coach>
      )}
      <div className="trio tiles">
        <section className="card"><small>Précision</small><b className="big">{dec(s.avg!)}</b></section>
        <section className="card"><small>Niveau de jeu</small><b className="big">{Math.round(s.level! / 10) * 10}</b></section>
        <section className="card"><small>Parties</small><b className="big">{s.n}</b></section>
      </div>
      <section className="card">
        <h3>Résultats</h3>
        <div className="wdl tall" role="img" aria-label={`${s.wins} victoires, ${s.draws} nulles, ${s.losses} défaites`}>
          {s.wins > 0 && <i className="w" style={{ flex: s.wins }}>{s.wins}</i>}{s.draws > 0 && <i className="d" style={{ flex: s.draws }}>{s.draws}</i>}{s.losses > 0 && <i className="l" style={{ flex: s.losses }}>{s.losses}</i>}
        </div>
        <div className="legend"><span><i className="w" />Victoires</span><span><i className="d" />Nulles</span><span><i className="l" />Défaites</span></div>
      </section>
      <section className="card">
        <h3>Précision, partie après partie</h3>
        <LineChart title="Précision par partie" points={s.accuracy.map((a, i) => ({ x: i, y: trend[i], label: ago(a.at) }))} dots={s.accuracy.map((a) => a.value)} fmt={(v) => dec(v, Number.isInteger(v) ? 0 : 1)} />
        <small>Les points sont tes parties, la ligne est la moyenne des cinq dernières.</small>
      </section>
      {s.tags.length > 0 && (
        <section className="card">
          <h3>D’où viennent tes erreurs</h3>
          <Bars rows={s.tags.slice(0, 7).map((t) => ({ key: t.tag, label: TAGS[t.tag].label, value: t.n, text: String(t.n), onClick: () => go(`/puzzles/perso?themes=${TAGS[t.tag].theme}&min=${Math.round(rating - 250)}&max=${Math.round(rating + 150)}`) }))} />
          <small>Touche une ligne pour t’entraîner sur ce thème.</small>
        </section>
      )}
      <section className="card">
        <h3>Ce que chaque coup te coûte</h3>
        <Bars rows={s.phases.filter((p) => p.moves > 0).map((p) => ({ key: p.phase, label: PHASE[p.phase], value: p.loss, text: `${dec(p.loss)} %` }))} />
        <small>Chances de gain perdues en moyenne à chaque coup. Plus c’est court, mieux c’est.</small>
      </section>
      <section className="card">
        <h3>Tes coups, par partie</h3>
        <ul className="cls-grid">{ORDER.map((k) => { const c = s.classes.find((x) => x.cls === k); return c && <li key={k}><ClsIcon cls={k} size={22} /><span>{CLASSES[k].many}</span><b className="num">{dec(c.per)}</b></li>; })}</ul>
      </section>
      <section className="card">
        <h3>Tes ouvertures</h3>
        <table className="data">
          <thead><tr><th scope="col">Ouverture</th><th scope="col">Parties</th><th scope="col">Score</th><th scope="col">Précision</th></tr></thead>
          <tbody>
            {s.colors.filter((c) => c.n).map((c) => <tr key={c.color} className="sum"><th scope="row"><i className={`stone ${c.color}`} /> {c.color === 'white' ? 'Avec les blancs' : 'Avec les noirs'}</th><td>{c.n}</td><td>{Math.round(c.score * 100)} %</td><td>{dec(c.acc)}</td></tr>)}
            {s.openings.slice(0, 10).map((o) => <tr key={o.name}><th scope="row">{o.name}</th><td>{o.n}</td><td>{Math.round(o.score * 100)} %</td><td>{dec(o.acc)}</td></tr>)}
          </tbody>
        </table>
      </section>
    </>
  );
}

function PuzzleStats() {
  const attempts = useRows('attempts');
  const runs = useRows('runs');
  const p = useApp((s) => s.profile.puzzle);
  const curve = useMemo(() => ratingCurve(attempts ?? []), [attempts]);
  const themes = useMemo(() => themeRates(attempts ?? []).filter((t) => mainThemes([t.theme]).length), [attempts]);
  if (!attempts || !runs) return null;
  if (!attempts.length) return <Empty mood="pensif" title="Aucun problème résolu" action={<Button kind="go" onClick={() => go('/puzzles/classe')}>Résoudre un problème</Button>}>Ta courbe de classement apparaîtra ici.</Empty>;
  const ok = attempts.filter((a) => a.ok).length;
  const weak = themes.slice().sort((a, b) => a.rate - b.rate).slice(0, 8);
  const best = (m: string) => Math.max(0, ...runs.filter((r) => r.mode === m).map((r) => r.score));
  return (
    <>
      <div className="trio tiles">
        <section className="card"><small>Classement</small><b className="big">{Math.round(p.rating)}</b></section>
        <section className="card"><small>Record</small><b className="big">{Math.round(p.peak)}</b></section>
        <section className="card"><small>Réussis</small><b className="big">{Math.round((ok / attempts.length) * 100)} %</b></section>
      </div>
      {curve.length > 1 && <section className="card"><h3>Ton classement</h3><LineChart title="Classement des problèmes" points={curve.map((c, i) => ({ x: i, y: c.value, label: ago(c.at) }))} /></section>}
      {weak.length > 0 && (
        <section className="card">
          <h3>À travailler en premier</h3>
          <Bars max={1} rows={weak.map((t) => ({ key: t.theme, label: themeLabel(t.theme), value: t.rate, text: `${Math.round(t.rate * 100)} %`, note: plural(t.n, 'problème'), onClick: () => go(`/puzzles/perso?themes=${t.theme}&min=${Math.round(p.rating - 250)}&max=${Math.round(p.rating + 150)}`) }))} />
          <small>Taux de réussite par thème, du plus faible au plus fort.</small>
        </section>
      )}
      <section className="card">
        <h3>Records</h3>
        <table className="data"><tbody>
          {[['rush3', '3 minutes'], ['rush5', '5 minutes'], ['survie', 'Survie'], ['battle', 'Duel'], ['vision', 'Vision, 30 secondes']].map(([k, l]) => <tr key={k}><th scope="row">{l}</th><td>{best(k) || '–'}</td></tr>)}
          <tr><th scope="row">Problèmes résolus</th><td>{ok} sur {attempts.length}</td></tr>
        </tbody></table>
      </section>
    </>
  );
}
