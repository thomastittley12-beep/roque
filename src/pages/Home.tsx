import { useEffect, useMemo, useState } from 'react';
import { BarChart3, BookOpen, CalendarCheck, Check, CircleUserRound, Flame, Play, Puzzle, RotateCcw, Settings2 } from 'lucide-react';
import { GameLine } from '../components/GameRow';
import { SiteForm } from '../components/ImportGames';
import { Mascot, type Mood } from '../components/Mascot';
import { Button, Card, Coach, IconButton } from '../components/ui';
import { loadGame, type LiveGame } from '../lib/coach/live';
import { botById } from '../lib/coach/bots';
import type { AttemptRow, CardRow, GameRow } from '../lib/db/types';
import { dayOf, dec, plural, streak } from '../lib/format';
import { useRows } from '../lib/hooks';
import { dayNumber } from '../lib/puzzles/load';
import { go } from '../lib/router';
import { isDue } from '../lib/srs';
import { useApp } from '../lib/state';

const DAILY_PUZZLES = 5;
interface Step { key: string; title: string; sub: string; done: boolean; to: string; icon: typeof Puzzle }

/** Le programme du jour : court, et toujours dans le même ordre. */
function planOf(games: GameRow[], cards: CardRow[], attempts: AttemptRow[]): Step[] {
  const today = dayOf(Date.now());
  const due = cards.filter((c) => c.kind === 'erreur' && isDue(c)).length;
  const lines = cards.filter((c) => c.kind === 'ouverture' && isDue(c)).length;
  const seen = cards.filter((c) => c.kind === 'erreur' && c.srs.last && dayOf(c.srs.last) === today).length;
  const last = games.filter((g) => g.me).sort((a, b) => b.playedAt - a.playedAt)[0];
  const daily = attempts.some((a) => a.id === `jour-${dayNumber()}`);
  const rated = attempts.filter((a) => a.mode === 'classe' && dayOf(a.at) === today).length;
  const steps: Step[] = [];
  if (last && !last.summary) steps.push({ key: 'partie', title: 'Regarde ta dernière partie', sub: `Contre ${last.me === 'white' ? last.black : last.white}`, done: false, to: `/partie/${last.id}`, icon: BookOpen });
  if (due || seen) steps.push({ key: 'erreurs', title: 'Rejoue tes erreurs', sub: due ? plural(Math.min(20, due), 'position à revoir', 'positions à revoir') : 'Fait pour aujourd’hui', done: !due, to: '/puzzles/erreurs', icon: RotateCcw });
  steps.push({ key: 'jour', title: 'Problème du jour', sub: daily ? 'Fait pour aujourd’hui' : 'Un seul essai compte', done: daily, to: '/puzzles/jour', icon: CalendarCheck });
  steps.push({ key: 'classes', title: `${DAILY_PUZZLES} problèmes classés`, sub: rated >= DAILY_PUZZLES ? 'Fait pour aujourd’hui' : `${rated} sur ${DAILY_PUZZLES}`, done: rated >= DAILY_PUZZLES, to: '/puzzles/classe', icon: Puzzle });
  if (lines) steps.push({ key: 'lignes', title: 'Révise tes ouvertures', sub: plural(lines, 'ligne à revoir', 'lignes à revoir'), done: false, to: '/ouvertures', icon: BookOpen });
  return steps;
}

export function Home() {
  const profile = useApp((s) => s.profile);
  const session = useApp((s) => s.session);
  const games = useRows('games');
  const cards = useRows('cards');
  const attempts = useRows('attempts');
  const runs = useRows('runs');
  const [live, setLive] = useState<LiveGame>();
  useEffect(() => { void loadGame().then(setLive); }, []);
  const plan = useMemo(() => (games && cards && attempts ? planOf(games, cards, attempts) : []), [games, cards, attempts]);
  const run = useMemo(() => streak([...(attempts ?? []).map((a) => a.at), ...(runs ?? []).map((r) => r.at), ...(cards ?? []).flatMap((c) => c.srs.last ?? [])]), [attempts, runs, cards]);
  if (!games || !cards || !attempts || !runs) return <div className="page" />;
  if (!profile.onboarded) return <Welcome />;

  const reviewed = games.filter((g) => g.summary && g.me).sort((a, b) => b.playedAt - a.playedAt);
  const recent = reviewed.slice(0, 10);
  const acc = recent.length ? recent.reduce((s, g) => s + g.summary!.accuracy[g.me!], 0) / recent.length : undefined;
  const left = plan.filter((s) => !s.done).length;
  const next = plan.find((s) => !s.done);
  const [mood, badge, text]: [Mood, string, string] = !left
    ? ['fier', 'Journée complète !', run.days > 1 ? `${run.days} jours d’affilée. Une petite partie pour le plaisir ?` : 'Tu as tout fait. Une petite partie pour le plaisir ?']
    : left < plan.length
      ? ['content', 'Beau début', `Encore ${plural(left, 'étape')}. On continue ?`]
      : ['content', new Date().getHours() < 18 ? 'Bonjour !' : 'Bonsoir !', 'Voici ton programme du jour. Quinze minutes suffisent.'];
  return (
    <div className="page">
      <header className="top home">
        <div className="brand"><Mascot size={36} /><b>Roque</b></div>
        <div className="top-actions">
          {run.days > 0 && <span className={`flame ${run.today ? 'on' : ''}`} title={`${plural(run.days, 'jour')} d’affilée`}><Flame size={20} /> <b className="num">{run.days}</b></span>}
          <IconButton label={session ? `Compte ${session.pseudo}` : 'Compte'} onClick={() => go('/compte')}><CircleUserRound size={23} /></IconButton>
          <IconButton label="Réglages" onClick={() => go('/reglages')}><Settings2 size={23} /></IconButton>
        </div>
      </header>
      <main className="content">
        <Coach mood={mood} badge={badge}>{text}</Coach>
        {live && (
          <Card onClick={() => go('/jouer/partie')} className="resume">
            <span className="row-main"><b>Reprendre ta partie</b><small>{live.kind === 'coach' ? 'Avec le coach' : `Contre ${botById(live.bot ?? '')?.name}`}, coup {Math.floor(live.plies.length / 2) + 1}</small></span><Play size={22} />
          </Card>
        )}
        <ol className="plan list">
          {plan.map((s) => (
            <li key={s.key} className={s.done ? 'done' : ''}>
              <button type="button" className="row" onClick={() => go(s.to)}>
                <span className="step">{s.done ? <Check size={19} strokeWidth={3} /> : <s.icon size={20} />}</span>
                <span className="row-main"><b>{s.title}</b><small>{s.sub}</small></span>
              </button>
            </li>
          ))}
        </ol>
        {next && <Button kind="go" big wide onClick={() => go(next.to)}>{left === plan.length ? 'Commencer' : 'Continuer'}</Button>}
        <div className="trio">
          <Card onClick={() => go('/puzzles')}><small>Problèmes</small><b className="big num">{Math.round(profile.puzzle.rating)}</b></Card>
          <Card onClick={() => go('/stats')}><small>Précision</small><b className="big num">{acc === undefined ? '–' : dec(acc)}</b></Card>
          <Card onClick={() => go('/stats')}><small>Tes stats</small><BarChart3 size={28} /></Card>
        </div>
        {games.length > 0
          ? <><div className="sect"><h2>Dernières parties</h2><button type="button" onClick={() => go('/parties')}>Tout voir</button></div>
            <div className="list">{games.slice().sort((a, b) => b.playedAt - a.playedAt).slice(0, 3).map((g) => <GameLine key={g.id} game={g} />)}</div></>
          : <Card onClick={() => go('/parties')} className="resume"><span className="row-main"><b>Importe tes parties</b><small>Je t’explique chacun de tes coups, comme un vrai coach</small></span><BookOpen size={24} /></Card>}
      </main>
    </div>
  );
}

function Welcome() {
  const update = useApp((s) => s.update);
  return (
    <div className="page">
      <main className="content welcome">
        <Mascot mood="fier" size={132} />
        <h1>Salut, moi c’est Roque</h1>
        <p>Je relis tes parties, je t’explique tes coups et je te prépare des exercices sur tes propres erreurs. Tout est gratuit.</p>
        <SiteForm cta="C’est parti" onDone={(n) => go(n ? '/parties' : '/')} />
        <Button kind="ghost" wide onClick={() => void update({ onboarded: true })}>Je n’ai pas de compte, on verra plus tard</Button>
        <p><small>Déjà un compte Roque ? <a href="#/compte">Connecte-toi</a></small></p>
      </main>
    </div>
  );
}
