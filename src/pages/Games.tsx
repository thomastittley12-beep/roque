import { useMemo, useState } from 'react';
import { ListChecks, Plus, RefreshCw, X } from 'lucide-react';
import { GameLine } from '../components/GameRow';
import { PgnForm, SiteForm } from '../components/ImportGames';
import { Button, Empty, IconButton, Page, Progress, Segmented, Sheet } from '../components/ui';
import { plural } from '../lib/format';
import { useRows } from '../lib/hooks';
import { refreshGames, type Site } from '../lib/import/service';
import { analyzeAll, stopAnalysis, useQueue } from '../lib/review/queue';
import { go, useRoute } from '../lib/router';
import { toast, useApp } from '../lib/state';

type Filter = 'toutes' | 'afaire' | 'faites';
type Source = 'site' | 'pgn';

export function Games() {
  const games = useRows('games');
  const profile = useApp((s) => s.profile);
  const q = useQueue();
  const { query } = useRoute();
  const [add, setAdd] = useState<Source | undefined>(query.get('ajout') === 'pgn' ? 'pgn' : undefined);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('toutes');
  const [shown, setShown] = useState(40);
  const sorted = useMemo(() => games?.slice().sort((a, b) => b.playedAt - a.playedAt), [games]);
  const sites = (['chesscom', 'lichess'] as Site[]).filter((s) => profile[s]);
  const refresh = async () => {
    setBusy(true);
    const r = await Promise.allSettled(sites.map((s) => refreshGames(s)));
    setBusy(false);
    const bad = r.find((x) => x.status === 'rejected');
    const n = r.reduce((s, x) => s + (x.status === 'fulfilled' ? x.value : 0), 0);
    if (n) toast(plural(n, 'nouvelle partie', 'nouvelles parties'), 'ok');
    if (bad) toast(bad.reason instanceof Error ? bad.reason.message : 'Actualisation impossible', 'erreur');
    else if (!n) toast('Aucune nouvelle partie');
  };
  if (!sorted) return <Page title="Tes parties">{null}</Page>;
  const list = sorted.filter((g) => filter === 'toutes' || (filter === 'faites') === !!g.summary);
  const todo = sorted.filter((g) => g.me && !g.summary && g.id !== q.current && !q.ids.includes(g.id)).slice(0, 10);
  return (
    <Page title="Tes parties" actions={<>
      {sites.length > 0 && <IconButton label="Actualiser" disabled={busy} onClick={() => void refresh()}><RefreshCw size={21} className={busy ? 'spin' : ''} /></IconButton>}
      <IconButton label="Ajouter des parties" onClick={() => setAdd('site')}><Plus size={24} /></IconButton>
    </>}>
      {!sorted.length ? (
        <Empty mood="content" title="On commence par tes parties" action={<Button kind="go" big onClick={() => setAdd('site')}>Importer mes parties</Button>}>
          Donne-moi ton nom d’utilisateur Chess.com ou Lichess, et je t’explique chacun de tes coups.
        </Empty>
      ) : (
        <>
          {q.total > 0 ? (
            <section className="card batch">
              <div className="batch-top"><b>Analyse {Math.min(q.total, q.done + 1)} sur {q.total}</b><IconButton label="Arrêter l’analyse" onClick={stopAnalysis}><X size={20} /></IconButton></div>
              <Progress value={(q.done + q.p) / q.total} label="Analyse des parties" />
              <small>Garde l’app ouverte. Tu peux continuer à jouer.</small>
            </section>
          ) : todo.length > 1 && (
            <Button wide icon={<ListChecks size={20} />} onClick={() => analyzeAll(todo.map((g) => g.id))}>Analyser les {todo.length} dernières</Button>
          )}
          <Segmented label="Filtre" value={filter} onChange={setFilter} options={[{ value: 'toutes', label: 'Toutes' }, { value: 'afaire', label: 'À analyser' }, { value: 'faites', label: 'Analysées' }]} />
          {list.length ? <div className="list">{list.slice(0, shown).map((g) => <GameLine key={g.id} game={g} />)}</div> : <p className="center">{filter === 'faites' ? 'Aucune partie analysée pour l’instant.' : 'Tout est analysé !'}</p>}
          {list.length > shown && <Button wide onClick={() => setShown(shown + 60)}>Voir plus</Button>}
        </>
      )}
      {add && <AddSheet start={add} onClose={() => { setAdd(undefined); if (query.has('ajout')) go('/parties', true); }} />}
    </Page>
  );
}

function AddSheet({ start, onClose }: { start: Source; onClose: () => void }) {
  const [tab, setTab] = useState(start);
  return (
    <Sheet title="Ajouter des parties" onClose={onClose}>
      <Segmented label="Source" value={tab} onChange={setTab} options={[{ value: 'site', label: 'Depuis un site' }, { value: 'pgn', label: 'Coller un PGN' }]} />
      {tab === 'site' ? <SiteForm onDone={onClose} onPaste={() => setTab('pgn')} /> : <PgnForm onDone={(id) => { onClose(); if (id) go(`/partie/${id}`); }} />}
    </Sheet>
  );
}
