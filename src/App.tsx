import { Component, Suspense, lazy, useEffect, type ReactNode } from 'react';
import { BookOpen, Dumbbell, House, Puzzle, Swords } from 'lucide-react';
import { Button, Empty, Toasts } from './components/ui';
import { Mascot } from './components/Mascot';
import { useRoute } from './lib/router';
import { startFriends, stopFriends, useFriends, waiting } from './lib/friends/store';
import { useApp } from './lib/state';
import { Home } from './pages/Home';

const Games = lazy(() => import('./pages/Games').then((m) => ({ default: m.Games })));
const ReviewPage = lazy(() => import('./pages/Review').then((m) => ({ default: m.ReviewPage })));
const PlayHub = lazy(() => import('./pages/PlayHub').then((m) => ({ default: m.PlayHub })));
const PlayGame = lazy(() => import('./pages/PlayGame').then((m) => ({ default: m.PlayGame })));
const PuzzleHub = lazy(() => import('./pages/PuzzleHub').then((m) => ({ default: m.PuzzleHub })));
const PuzzleSolve = lazy(() => import('./pages/PuzzleSolve').then((m) => ({ default: m.PuzzleSolve })));
const Rush = lazy(() => import('./pages/Rush').then((m) => ({ default: m.Rush })));
const Mistakes = lazy(() => import('./pages/Mistakes').then((m) => ({ default: m.Mistakes })));
const Train = lazy(() => import('./pages/Train').then((m) => ({ default: m.Train })));
const Tactics = lazy(() => import('./pages/Tactics').then((m) => ({ default: m.Tactics })));
const Openings = lazy(() => import('./pages/Openings').then((m) => ({ default: m.Openings })));
const Course = lazy(() => import('./pages/Course').then((m) => ({ default: m.Course })));
const Endgames = lazy(() => import('./pages/Endgames').then((m) => ({ default: m.Endgames })));
const Vision = lazy(() => import('./pages/Vision').then((m) => ({ default: m.Vision })));
const Analysis = lazy(() => import('./pages/Analysis').then((m) => ({ default: m.Analysis })));
const Stats = lazy(() => import('./pages/Stats').then((m) => ({ default: m.Stats })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
const Account = lazy(() => import('./pages/Account').then((m) => ({ default: m.Account })));
const Friends = lazy(() => import('./pages/Friends').then((m) => ({ default: m.Friends })));
const AddFriend = lazy(() => import('./pages/Friends').then((m) => ({ default: m.AddFriend })));
const FriendGame = lazy(() => import('./pages/FriendGame').then((m) => ({ default: m.FriendGame })));
const About = lazy(() => import('./pages/About').then((m) => ({ default: m.About })));

const TABS = [
  { to: '/', label: 'Accueil', icon: House, match: ['', 'stats', 'reglages', 'compte', 'apropos'] },
  { to: '/parties', label: 'Parties', icon: BookOpen, match: ['parties', 'partie'] },
  { to: '/jouer', label: 'Jouer', icon: Swords, match: ['jouer', 'amis', 'ajouter'] },
  { to: '/puzzles', label: 'Problèmes', icon: Puzzle, match: ['puzzles'] },
  { to: '/entrainer', label: 'Apprendre', icon: Dumbbell, match: ['entrainer', 'ouvertures', 'finales', 'vision', 'analyse'] },
];

/** Écrans où l'échiquier a besoin de toute la hauteur. */
const immersive = (parts: string[]): boolean =>
  (parts[0] === 'partie' && parts[2] === 'coups') || (parts[0] === 'jouer' && parts.length > 1) || (parts[0] === 'puzzles' && parts.length > 1) || (parts[0] === 'amis' && parts.length > 1)
  || (parts[0] === 'finales' && parts.length > 1) || (parts[0] === 'ouvertures' && parts.length > 1) || parts[0] === 'vision' || parts[0] === 'analyse';

function Screen() {
  const { parts, query } = useRoute();
  const [a, b, c] = parts;
  switch (a) {
    case undefined: return <Home />;
    case 'parties': return <Games />;
    case 'partie': return <ReviewPage key={b} id={b} view={c} />;
    case 'jouer': return b ? <PlayGame key={b} mode={b} arg={c} /> : <PlayHub />;
    case 'puzzles':
      if (!b) return <PuzzleHub />;
      if (b === 'erreurs') return <Mistakes />;
      if (b === 'rush' || b === 'battle') return <Rush key={`${b}${c}`} mode={b === 'battle' ? 'battle' : c} />;
      return <PuzzleSolve key={`${b}${query}`} mode={b} query={query} />;
    case 'entrainer': return b === 'tactique' ? <Tactics key={c} theme={c} /> : <Train />;
    case 'ouvertures': return b === 'explorer' ? <Openings query={query} /> : b ? <Course key={b} id={b} /> : <Train section="ouvertures" />;
    case 'finales': return <Endgames key={b} id={b} />;
    case 'vision': return <Vision />;
    case 'analyse': return <Analysis query={query} />;
    case 'stats': return <Stats />;
    case 'reglages': return <Settings />;
    case 'compte': return <Account />;
    case 'amis': return b === 'partie' && c ? <FriendGame key={c} id={c} /> : <Friends />;
    case 'ajouter': return b ? <AddFriend key={b} pseudo={b} /> : <Friends />;
    case 'apropos': return <About />;
    default: return <Empty title="Cette page n’existe pas" action={<Button kind="go" onClick={() => { location.hash = '/'; }}>Accueil</Button>} />;
  }
}

class Guard extends Component<{ children: ReactNode; at: string }, { error?: Error; at: string }> {
  state: { error?: Error; at: string } = { at: this.props.at };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(p: { at: string }, s: { at: string; error?: Error }) { return p.at === s.at ? null : { at: p.at, error: undefined }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Empty mood="inquiet" title="Quelque chose a planté" action={<Button kind="go" onClick={() => location.reload()}>Recharger</Button>}>
        Tes données sont intactes. {this.state.error.message}
      </Empty>
    );
  }
}

export function App() {
  const { parts, path } = useRoute();
  const ready = useApp((s) => s.ready);
  const pieces = useApp((s) => s.profile.settings.pieces);
  const known = useApp((s) => s.profile.onboarded);
  const account = useApp((s) => s.session?.userId);
  const calls = useFriends(waiting);
  useEffect(() => { if (account) startFriends(account); else stopFriends(); }, [account]);
  useEffect(() => {
    if (pieces === 'roque') return;
    const id = `pieces-${pieces}`;
    if (document.getElementById(id)) return;
    const l = document.createElement('link');
    l.id = id; l.rel = 'stylesheet'; l.href = `${import.meta.env.BASE_URL}pieces/${pieces}.css`;
    document.head.append(l);
  }, [pieces]);
  if (!ready) return null;
  const here = parts[0] ?? '';
  return (
    <div className="shell">
      <div className="view">
        <Guard at={path}><Suspense fallback={<div className="page" />}><Screen /></Suspense></Guard>
      </div>
      {!immersive(parts) && (known || here) && (
        <nav className="tabs" aria-label="Navigation">
          <a href="#/" className="brand" aria-hidden="true" tabIndex={-1}><Mascot size={40} /><b>Roque</b></a>
          {TABS.map(({ to, label, icon: Icon, match }) => (
            <a key={to} href={`#${to}`} aria-current={match.includes(here) ? 'page' : undefined}><span className="tab-icon"><Icon size={24} strokeWidth={2.2} />{to === '/jouer' && calls > 0 && <b className="badge" aria-label={`${calls} en attente`}>{calls}</b>}</span>{label}</a>
          ))}
        </nav>
      )}
      <Toasts />
    </div>
  );
}
