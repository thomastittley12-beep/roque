import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Crown, Flag, Handshake, RotateCcw, Share2, Swords, X } from 'lucide-react';
import { listeCoups, restant, trait, type Camp, type Partie } from '../../supabase/functions/jeu/regles';
import { FriendFace } from '../components/BotFace';
import { Board } from '../components/Board';
import { Gate } from '../components/Gate';
import { Moves, PlayerBar, StepTools, Tool } from '../components/game';
import { Taken } from '../components/Taken';
import { Button, Coach, Empty, Header, Page, Sheet } from '../components/ui';
import { INITIAL_FEN, other, posFromFen } from '../lib/chess/core';
import { clockText } from '../lib/format';
import { serverNow } from '../lib/friends/api';
import { REASONS, cadenceOf, colorOf, foeId, foeName, keepGame, mineToMove, outcomeOf, pliesOf, score } from '../lib/friends/game';
import { share } from '../lib/friends/share';
import { act, fetchGame, friendOf, isOnline, playMove, refresh, useFriends, withPending } from '../lib/friends/store';
import { useInterval, useWakeLock } from '../lib/hooks';
import { go } from '../lib/router';
import { moveSound, play } from '../lib/sound';
import { attempt } from './Friends';

export function FriendGame({ id }: { id: string }) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return <Page title="Partie entre amis" parent="/amis"><Empty title="Ce lien n’est pas valide">Demande à ton ami de te l’envoyer à nouveau.</Empty></Page>;
  return <Gate title="Partie entre amis" start="entrer" intro="Un ami t’attend pour jouer ! Connecte-toi pour le rejoindre. Si Roque est déjà sur ton écran d’accueil, ouvre-le plutôt : le défi t’y attend.">{(me) => <Load id={id} me={me} />}</Gate>;
}

function Load({ id, me }: { id: string; me: string }) {
  const p = useFriends((s) => s.games[id]);
  const loaded = useFriends((s) => s.loaded);
  const offline = useFriends((s) => s.offline);
  const [asked, setAsked] = useState(false);
  useEffect(() => { if (loaded && !p) void fetchGame(id).finally(() => setAsked(true)); }, [loaded, id]);
  if (p?.statut === 'defi') return <Waiting p={p} me={me} />;
  if (p?.statut === 'annulee') return <Cancelled p={p} me={me} />;
  if (p) return <Table key={p.id} server={p} me={me} />;
  return (
    <Page title="Partie entre amis" parent="/amis">
      {offline ? <Empty mood="inquiet" title="Pas de connexion">Je réessaie tout seul dès que le réseau revient.</Empty>
        : asked && <Empty mood="inquiet" title="Partie introuvable" action={<Button kind="go" onClick={() => go('/amis', true)}>Mes amis</Button>}>Elle n’existe plus, ou elle n’est pas à toi.</Empty>}
    </Page>
  );
}

const names = (p: Partie, me: string): [string, string] => (p.blanc === me ? [p.blanc_nom, p.noir_nom] : [p.noir_nom, p.blanc_nom]);

function Duel({ p, me, middle, won }: { p: Partie; me: string; middle: string; won?: 'moi' | 'ami' }) {
  const [mine, theirs] = names(p, me);
  return (
    <div className="duel">
      <div>{won === 'moi' && <Crown className="crown" size={30} />}<FriendFace name={mine} size={92} /><b>{mine}</b></div>
      <b className="vs">{middle}</b>
      <div>{won === 'ami' && <Crown className="crown" size={30} />}<FriendFace name={theirs} size={92} /><b>{theirs}</b></div>
    </div>
  );
}

function Waiting({ p, me }: { p: Partie; me: string }) {
  const mine = p.par === me;
  const foe = foeName(p, me);
  const online = useFriends((s) => isOnline(s.seen[foeId(p, me)]));
  useWakeLock(true);
  const color = p.hasard ? 'couleurs au hasard' : `${mine ? 'tu prends' : 'tu as'} les ${colorOf(p, me) === 'white' ? 'blancs' : 'noirs'}`;
  return (
    <Page title={mine ? 'Défi envoyé' : 'On te défie !'} parent="/amis" className="waiting">
      <Duel p={p} me={me} middle="contre" />
      <p className="center lead"><b>{cadenceOf(p)}</b>, {color}</p>
      {mine ? (
        <>
          <Coach mood="pensif">{online ? <>{foe} a l’app ouverte. La partie commence dès que ton défi est accepté.</> : <>{foe} n’a pas l’app ouverte. Envoie-lui le lien par message : il mène droit à ce défi.</>}</Coach>
          <Button kind={online ? 'plain' : 'go'} big={!online} wide icon={<Share2 size={20} />} onClick={() => void share(`Je t’attends sur Roque pour une partie d’échecs (${cadenceOf(p).toLowerCase()}).`, `/amis/partie/${p.id}`)}>Envoyer le lien</Button>
          <Button kind="ghost" wide icon={<X size={19} />} onClick={() => void attempt(() => act('annuler', { id: p.id })).then((ok) => { if (ok) go('/amis', true); })}>Annuler le défi</Button>
        </>
      ) : (
        <>
          <Button kind="go" big wide icon={<Swords size={22} />} onClick={() => void attempt(() => act('accepter', { id: p.id }))}>Jouer contre {foe}</Button>
          <Button kind="ghost" wide onClick={() => void attempt(() => act('annuler', { id: p.id })).then((ok) => { if (ok) go('/amis', true); })}>Pas maintenant</Button>
        </>
      )}
    </Page>
  );
}

function Cancelled({ p, me }: { p: Partie; me: string }) {
  const refused = p.raison === 'refus' && p.par === me;
  return (
    <Page title="Partie entre amis" parent="/amis">
      <Empty mood="pensif" title={refused ? `${foeName(p, me)} ne peut pas jouer` : 'Partie annulée'} action={<Button kind="go" onClick={() => go('/amis', true)}>Mes amis</Button>}>
        {refused ? 'Ce sera pour une autre fois. Tu peux lui renvoyer un défi quand tu veux.' : 'Elle ne compte pas dans votre score.'}
      </Empty>
    </Page>
  );
}

/** À part, pour ne pas redessiner l'échiquier dix fois par seconde. */
function Clock({ p, camp, mine }: { p: Partie; camp: Camp; mine?: boolean }) {
  const [, tick] = useState(0);
  const on = p.statut === 'en-cours' && trait(p) === camp && listeCoups(p).length >= 2;
  const ms = restant(p, camp, serverNow());
  const warned = useRef(ms !== null && ms < 20_000);
  useInterval(() => {
    tick((n) => n + 1);
    if (mine && !warned.current && (restant(p, camp, serverNow()) ?? 1e9) < 20_000) { warned.current = true; play('tic'); }
  }, on && ms !== null ? 100 : null);
  if (ms === null) return null;
  return <span className={`clock ${on ? 'on' : ''} ${ms < 20_000 ? 'low' : ''}`}>{clockText(ms)}</span>;
}

function Table({ server, me }: { server: Partie; me: string }) {
  const id = server.id;
  const pending = useFriends((s) => s.pending[id]);
  const live = useFriends((s) => s.live);
  const offline = useFriends((s) => s.offline);
  const seen = useFriends((s) => s.seen[foeId(server, me)]);
  const online = isOnline(seen);
  const link = useFriends((s) => s.links.find((l) => l.a === foeId(server, me) || l.b === foeId(server, me)));
  const rematch = useFriends((s) => (server.revanche ? s.games[server.revanche] : undefined)
    ?? Object.values(s.games).find((x) => x.statut === 'defi' && foeId(x, me) === foeId(server, me)));
  const p = useMemo(() => withPending(server, pending, me), [server, pending, me]);
  const side = colorOf(p, me);
  const foe = foeName(p, me);
  const [myName] = names(p, me);
  const plies = useMemo(() => pliesOf(listeCoups(p)), [p.coups]);
  const [idx, setIdx] = useState(plies.length - 1);
  const [sheet, setSheet] = useState<'fin' | 'quitter'>();
  const done = server.statut === 'finie';
  const mine = mineToMove(p, me);
  const atEnd = idx === plies.length - 1;
  const fen = idx < 0 ? INITIAL_FEN : plies[idx].fen;
  useWakeLock(!done);

  // Chaque nouveau coup ramène à la position du moment.
  const heard = useRef(plies.length);
  useEffect(() => {
    if (plies.length > heard.current) play(moveSound(plies[plies.length - 1].san));
    heard.current = plies.length;
    setIdx(plies.length - 1);
  }, [plies.length]);

  const ended = useRef(done);
  useEffect(() => { if (done && !ended.current) { ended.current = true; play('fini'); setSheet('fin'); } }, [done]);

  // Sans temps réel, on guette aussi la revanche après la partie.
  useInterval(() => { if (!document.hidden) void refresh(); }, done && !live && serverNow() - (server.fini_a ?? 0) < 600_000 ? 4000 : null);
  const waited = useRef(rematch?.statut === 'defi');
  useEffect(() => {
    if (rematch?.statut === 'defi') waited.current = true;
    if (rematch?.statut === 'en-cours' && waited.current) go(`/amis/partie/${rematch.id}`, true);
  }, [rematch?.statut, rematch?.id]);

  const onMove = (uci: string) => { if (mine && atEnd && !pending) void playMove(id, uci); };
  const review = async () => { await keepGame(server, me); go(`/partie/ami-${id}`); };
  const again = () => attempt(async () => {
    const r = rematch?.statut === 'defi' && rematch.par !== me ? await act('accepter', { id: rematch.id }) : await act('revanche', { id });
    if (r.partie?.statut === 'en-cours') go(`/amis/partie/${r.partie.id}`, true);
  });

  const o = done ? outcomeOf(server, me) : undefined;
  const why = server.raison ? REASONS[server.raison] : '';
  const early = listeCoups(p).length < 2;
  const offered = !done && p.nulle_par !== null && p.nulle_par !== me;
  const lost = offline || (pending && serverNow() - pending.at > 4000);
  const check = atEnd && mine && posFromFen(fen).isCheck();
  const dared = done && rematch?.statut === 'defi' && rematch.par !== me;
  const status = dared ? `${foe} veut sa revanche !` : done ? (o === 'gagne' ? `Tu gagnes : ${why}` : o === 'perdu' ? `${foe} gagne : ${why}` : `Nulle : ${why}`)
    : lost ? 'Connexion perdue, j’insiste…'
    : offered ? `${foe} te propose la nulle`
    : p.nulle_par === me ? 'Nulle proposée. La partie continue en attendant.'
    : mine ? (check ? 'Échec ! À toi de jouer' : early && p.base_ms !== null ? 'À toi. Les pendules partent après vos premiers coups.' : 'À toi de jouer')
    : seen !== undefined && !online && early ? `${foe} n’est pas là pour l’instant` : `Au tour de ton ami`;

  const rematchButton = (accept: string, asked: string) => (rematch?.statut === 'defi' && rematch.par === me
    ? <Button wide disabled icon={<RotateCcw size={19} />}>{asked}</Button>
    : <Button wide kind={dared ? 'go' : 'plain'} icon={<RotateCcw size={19} />} onClick={() => void again()}>{dared ? accept : rematch?.statut === 'en-cours' ? 'Rejoindre' : 'Revanche'}</Button>);
  const camps: Record<'white' | 'black', Camp> = { white: 'blanc', black: 'noir' };
  const bar = (c: 'white' | 'black') => (
    <PlayerBar name={c === side ? myName : foe} color={c} active={!done && (trait(p) === camps[c])} captured={<Taken fen={fen} by={c} />}
      face={<FriendFace name={c === side ? myName : foe} size={34} online={c === side || done || seen === undefined ? undefined : online} />}>
      <Clock p={p} camp={camps[c]} mine={c === side} />
    </PlayerBar>
  );
  return (
    <div className="page">
      <Header title={`Contre ${foe}`} parent="/amis" />
      <div className="stage ami">
        <div className="stage-main">
          {bar(other(side))}
          <Board fen={fen} side={side} last={plies[idx]?.uci} play={!done && p.statut === 'en-cours' && atEnd ? side : null} premove onMove={onMove} rev={pending ? 1 : 0} />
          {bar(side)}
        </div>
        <div className="stage-side">
          <Moves plies={plies} idx={idx} onSelect={setIdx} />
          <p className={`status ${mine && !done ? 'mine' : ''}`} aria-live="polite">{status}</p>
          <div className="bottom">
            {done ? (
              <div className="btns">
                {rematchButton('Accepter', 'Demandée…')}
                <Button kind={dared ? 'plain' : 'go'} icon={<BarChart3 size={21} />} onClick={() => void review()}>Voir le bilan</Button>
              </div>
            ) : offered ? (
              <div className="btns">
                <Button onClick={() => void attempt(() => act('sans-nulle', { id }))}>Continuer</Button>
                <Button kind="go" icon={<Handshake size={20} />} onClick={() => void attempt(() => act('nulle', { id }))}>Accepter la nulle</Button>
              </div>
            ) : (
              <div className="tools">
                <Tool icon={early ? <X size={25} /> : <Flag size={23} />} label={early ? 'Annuler' : 'Abandonner'} onClick={() => setSheet('quitter')} />
                <Tool icon={<Handshake size={25} />} label="Nulle" disabled={early || p.nulle_par === me} onClick={() => void attempt(() => act('nulle', { id }))} />
                <StepTools idx={idx} max={plies.length - 1} onSelect={setIdx} />
              </div>
            )}
          </div>
        </div>
      </div>
      {sheet === 'quitter' && !done && (
        <Sheet title={early ? 'Annuler la partie ?' : 'Abandonner la partie ?'} onClose={() => setSheet(undefined)}>
          <p>{early ? 'Vous n’avez pas encore joué tous les deux : elle ne comptera pas.' : `${foe} gagnera la partie.`}</p>
          <div className="btns">
            <Button onClick={() => setSheet(undefined)}>Continuer à jouer</Button>
            <Button kind="danger" onClick={() => { setSheet(undefined); void attempt(() => act(early ? 'annuler' : 'abandonner', { id })); }}>{early ? 'Annuler' : 'Abandonner'}</Button>
          </div>
        </Sheet>
      )}
      {sheet === 'fin' && done && (
        <Sheet title={o === 'gagne' ? 'Tu gagnes !' : o === 'perdu' ? `${foe} gagne` : 'Partie nulle'} onClose={() => setSheet(undefined)}>
          <Duel p={server} me={me} middle={o === 'gagne' ? '1 – 0' : o === 'perdu' ? '0 – 1' : '½ – ½'} won={o === 'gagne' ? 'moi' : o === 'perdu' ? 'ami' : undefined} />
          <p className="center">Fin : {why}. {link && <Total link={friendOf(link, me)} foe={foe} />}</p>
          <Button kind="go" big wide icon={<BarChart3 size={21} />} onClick={() => void review()}>Voir le bilan</Button>
          {rematchButton('Accepter la revanche', 'Revanche demandée…')}
        </Sheet>
      )}
    </div>
  );
}

function Total({ link: f, foe }: { link: ReturnType<typeof friendOf>; foe: string }) {
  const [a, b] = [score(f.wins, f.draws), score(f.losses, f.draws)];
  const [x, y] = [f.wins, f.losses];
  return <>Entre vous : {a} à {b}{x === y ? ', égalité' : x > y ? ', tu mènes' : `, ${foe} mène`}.</>;
}
