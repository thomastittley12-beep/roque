import { useEffect, useState } from 'react';
import { GraduationCap, Play, Swords } from 'lucide-react';
import { BotFace, FriendFace } from '../components/BotFace';
import { Mascot } from '../components/Mascot';
import { Button, Card, Page, Segmented, Sheet, Toggle } from '../components/ui';
import type { Color } from '../lib/chess/core';
import { BOTS, chesscomEq, type Bot } from '../lib/coach/bots';
import { loadGame, newGame, saveGame, type LiveGame } from '../lib/coach/live';
import { maiaState } from '../lib/engine/maia';
import { friendOf, useFriends, waiting } from '../lib/friends/store';
import { go } from '../lib/router';
import { useApp } from '../lib/state';

const COLORS: { value: Color | 'hasard'; label: string }[] = [{ value: 'white', label: 'Blancs' }, { value: 'hasard', label: 'Au hasard' }, { value: 'black', label: 'Noirs' }];
const CLOCKS = [{ value: '0', label: 'Sans' }, { value: '10', label: '10 min' }, { value: '5+3', label: '5 | 3' }, { value: '3', label: '3 min' }];

export function PlayHub() {
  const [current, setCurrent] = useState<LiveGame>();
  const [setup, setSetup] = useState<Bot | 'coach'>();
  useEffect(() => { void loadGame().then(setCurrent); }, []);
  return (
    <Page title="Jouer">
      {current && (
        <Card onClick={() => go('/jouer/partie')} className="resume">
          <span className="row-main"><b>Partie en cours</b><small>{current.kind === 'coach' ? 'Avec le coach' : `Contre ${BOTS.find((b) => b.id === current.bot)?.name}`}, coup {Math.floor(current.plies.length / 2) + 1}</small></span>
          <Play size={22} />
        </Card>
      )}
      <FriendCard />
      <Card onClick={() => setSetup('coach')} className="hero">
        <Mascot mood="content" size={92} />
        <span className="row-main"><b>Jouer avec le coach</b><small>Il commente tes coups, te prévient des menaces et te laisse reprendre.</small></span>
      </Card>
      <div className="sect"><h2>Adversaires</h2><small>Ils jouent comme des humains</small></div>
      <div className="bots">
        {BOTS.map((b) => (
          <button key={b.id} type="button" className="bot" onClick={() => setSetup(b)}>
            <BotFace bot={b} size={68} /><b>{b.name}</b><small>{b.elo}</small>
          </button>
        ))}
      </div>
      {setup && <Setup who={setup} current={current} onClose={() => setSetup(undefined)} />}
    </Page>
  );
}

function FriendCard() {
  const s = useFriends();
  const n = waiting(s);
  const pals = s.me ? s.links.filter((l) => l.statut === 'amis').map((l) => friendOf(l, s.me!).name) : [];
  const [a, b] = pals.length > 1 ? pals : [pals[0] ?? 'ami', 'toi'];
  return (
    <Card onClick={() => go('/amis')} className="hero">
      <span className="faces"><FriendFace name={a} size={62} /><FriendFace name={b} size={62} /></span>
      <span className="row-main"><b>Jouer contre un ami</b><small>{n ? 'On t’attend !' : pals.length ? 'En direct, puis le bilan complet de la partie.' : 'Ajoute-le par son pseudo et défie-le en direct.'}</small></span>
      {n > 0 && <span className="count">{n}</span>}
    </Card>
  );
}

function Setup({ who, current, onClose }: { who: Bot | 'coach'; current?: LiveGame; onClose: () => void }) {
  const st = useApp((s) => s.profile.settings);
  const set = useApp((s) => s.set);
  const coach = who === 'coach';
  const [elo, setElo] = useState(st.coachLevel);
  const [me, setMe] = useState<Color | 'hasard'>('white');
  const [clock, setClock] = useState('0');
  const start = async () => {
    const [m, i] = clock.split('+').map(Number);
    if (coach) await set({ coachLevel: elo });
    await saveGame(newGame({ kind: coach ? 'coach' : 'bot', elo: coach ? elo : who.elo, bot: coach ? undefined : who.id, me, minutes: m || undefined, inc: i }));
    go('/jouer/partie');
  };
  const needsMaia = (coach || !who.engine) && maiaState().status !== 'pret';
  return (
    <Sheet title={coach ? 'Partie avec le coach' : who.name} onClose={onClose}>
      {coach ? (
        <div className="level">
          <div className="level-top"><b className="num">{elo}</b><small>environ {chesscomEq(elo)} en rapide sur chess.com</small></div>
          <input type="range" min={600} max={2600} step={50} value={elo} onChange={(e) => setElo(Number(e.target.value))} aria-label="Niveau de l'adversaire" />
          <div className="level-ends"><small>Débutant</small><small>Expert</small></div>
        </div>
      ) : (
        <div className="bot-card"><BotFace bot={who} size={96} /><div><b className="num">{who.elo}</b> <small>{who.engine ? 'imbattable, ou presque' : `environ ${chesscomEq(who.elo)} en rapide sur chess.com`}</small><p>{who.tagline}</p></div></div>
      )}
      <Segmented label="Couleur" value={me} options={COLORS} onChange={setMe} />
      {!coach && <Segmented label="Pendule" value={clock} options={CLOCKS} onChange={setClock} />}
      {coach && (
        <div className="list">
          <Toggle label="Alertes de menace" sub="Une flèche rouge quand ton adversaire prépare quelque chose" on={st.threats} onChange={(v) => void set({ threats: v })} />
          <Toggle label="Flèches de suggestion" sub="Les trois meilleurs coups, en tout temps" on={st.suggestions} onChange={(v) => void set({ suggestions: v })} />
          <Toggle label="Voix du coach" on={st.voice} onChange={(v) => void set({ voice: v })} />
        </div>
      )}
      {current && <p><small>Ta partie en cours sera remplacée.</small></p>}
      <Button kind="go" big wide icon={coach ? <GraduationCap size={22} /> : <Swords size={22} />} onClick={start}>Commencer</Button>
      {needsMaia && <p className="center"><small>La première fois, l’adversaire se télécharge (46 Mo). Préfère le Wi-Fi.</small></p>}
    </Sheet>
  );
}
