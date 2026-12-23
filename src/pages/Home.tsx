import { useEffect, useMemo, useState } from 'react';
import { BarChart3, BookOpen, CalendarCheck, Check, CircleUserRound, Flame, Play, Puzzle, RotateCcw, Settings2, Swords, UserPlus } from 'lucide-react';
import { FriendFace } from '../components/BotFace';
import { GameLine } from '../components/GameRow';
import { SiteForm } from '../components/ImportGames';
import { Mascot, type Mood } from '../components/Mascot';
import { Sign, type SignMode } from '../components/Sign';
import { Button, Card, Coach, Header, IconButton } from '../components/ui';
import { loadGame, type LiveGame } from '../lib/coach/live';
import { botById } from '../lib/coach/bots';
import type { AttemptRow, CardRow, GameRow } from '../lib/db/types';
import { hasSession } from '../lib/db/account';
import { dayOf, dec, plural, streak } from '../lib/format';
import { cadenceOf, foeName, mineToMove } from '../lib/friends/game';
import { friendOf, useFriends, useName, waiting } from '../lib/friends/store';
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
  const checked = useApp((s) => s.checked);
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
          <IconButton label={session ? `Compte ${session.pseudo}` : 'Compte'} onClick={() => go('/compte')}>{session ? <FriendFace name={session.pseudo} size={30} /> : <CircleUserRound size={23} />}</IconButton>
          <IconButton label="Réglages" onClick={() => go('/reglages')}><Settings2 size={23} /></IconButton>
        </div>
      </header>
      <main className="content">
        <Coach mood={mood} badge={badge}>{text}</Coach>
        <Calls />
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
        {checked && !session && (
          <Card onClick={() => go('/compte')} className="resume">
            <span className="row-main"><b>Crée ton compte</b><small>Tes progrès te suivent partout, et tu peux jouer contre tes amis</small></span><UserPlus size={24} />
          </Card>
        )}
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

/** Premier écran : un compte d'abord, puis les parties à importer. */
function Welcome() {
  const update = useApp((s) => s.update);
  const session = useApp((s) => s.session);
  const checked = useApp((s) => s.checked);
  const name = useName();
  const [step, setStep] = useState<'debut' | SignMode | 'parties'>('debut');
  if (!checked && hasSession()) return <div className="page" />;
  if (!session && (step === 'creer' || step === 'entrer')) {
    return (
      <div className="page">
        <Header title={step === 'creer' ? 'Ton compte Roque' : 'Te revoilà'} onBack={() => setStep('debut')} />
        <main className="content">
          <Coach mood="content">{step === 'creer' ? 'Choisis un pseudo : c’est lui que tes amis chercheront pour te défier.' : 'Tes parties, tes erreurs et ton classement t’attendent.'}</Coach>
          <Sign key={step} start={step} />
        </main>
      </div>
    );
  }
  if (!session && step === 'debut') {
    return (
      <div className="page">
        <main className="content welcome">
          <Mascot mood="fier" size={132} />
          <h1>Salut, moi c’est Roque</h1>
          <p>Joue contre tes amis, puis je t’explique chacun de tes coups et je te prépare des exercices sur tes erreurs. Tout est gratuit.</p>
          <Button kind="go" big wide icon={<UserPlus size={22} />} onClick={() => setStep('creer')}>Créer mon compte</Button>
          <Button wide onClick={() => setStep('entrer')}>J’ai déjà un compte</Button>
          <Button kind="ghost" wide onClick={() => setStep('parties')}>Continuer sans compte</Button>
        </main>
      </div>
    );
  }
  return (
    <div className="page">
      <main className="content welcome">
        <Mascot mood="content" size={104} />
        <h1>{session ? `Bienvenue, ${name} !` : 'Tu joues déjà en ligne ?'}</h1>
        <p>{session ? 'Tu joues déjà en ligne ? Donne-moi ton nom d’utilisateur' : 'Donne-moi ton nom d’utilisateur'}, et je relis tes parties avec toi.</p>
        <Calls />
        <SiteForm cta="Importer mes parties" onDone={(n) => go(n ? '/parties' : '/')} />
        <Button kind="ghost" wide onClick={() => void update({ onboarded: true })}>Plus tard</Button>
      </main>
    </div>
  );
}

/** Ce qui attend une réponse : défis, demandes d'amis et parties où c'est ton tour. */
function Calls() {
  const s = useFriends();
  const n = waiting(s);
  if (!s.me || !n) return null;
  const me = s.me;
  const games = Object.values(s.games);
  const dare = games.find((p) => p.statut === 'defi' && p.par !== me);
  const turn = games.find((p) => mineToMove(p, me));
  const ask = s.links.find((l) => l.statut === 'attente' && l.par !== me);
  const p = dare ?? turn;
  const who = p ? foeName(p, me) : ask ? friendOf(ask, me).name : '';
  return (
    <Card onClick={() => go(n === 1 && p ? `/amis/partie/${p.id}` : '/amis')} className="resume">
      <FriendFace name={who} size={46} />
      <span className="row-main"><b>{dare ? `${who} te défie` : turn ? `À toi de jouer contre ${who}` : `${who} veut être ton ami`}</b><small>{n > 1 ? `Et ${plural(n - 1, 'autre réponse attendue', 'autres réponses attendues')}` : p ? cadenceOf(p) : 'Touche pour répondre'}</small></span>
      <Swords size={22} />
    </Card>
  );
}
