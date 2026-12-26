import { useState, type FormEvent } from 'react';
import { Check, Share2, Swords, UserMinus, UserPlus, X } from 'lucide-react';
import { FriendFace } from '../components/BotFace';
import { Gate } from '../components/Gate';
import { Button, Coach, Empty, Header, IconButton, Page, Segmented, Sheet } from '../components/ui';
import { listeCoups, type Partie } from '../../supabase/functions/jeu/regles';
import { ago, plural } from '../lib/format';
import { Refusal, explain, serverNow } from '../lib/friends/api';
import { CADENCES, cadence, cadenceOf, colorOf, foeId, foeName, mineToMove, score } from '../lib/friends/game';
import { act, friendOf, isOnline, useFriends, useName, type Friend } from '../lib/friends/store';
import { invite } from '../lib/friends/share';
import { useInterval } from '../lib/hooks';
import { go } from '../lib/router';
import { toast } from '../lib/state';

const INTRO = 'Pour jouer contre un ami, il te faut un compte. Il te trouvera par ton pseudo, et tes parties te suivront sur tous tes appareils.';
export const Friends = () => <Gate title="Tes amis" intro={INTRO}>{(me) => <List me={me} />}</Gate>;

/** Lance un geste et explique ce qui ne va pas, sans jamais bloquer l'écran. */
export async function attempt(run: () => Promise<unknown>): Promise<boolean> {
  try { await run(); return true; } catch (e) { toast(explain(e), 'erreur'); return false; }
}

const since = (t: number): string => {
  const min = Math.max(1, Math.round((serverNow() - t) / 60_000));
  return min < 60 ? `il y a ${min} min` : min < 1440 ? `il y a ${Math.round(min / 60)} h` : ago(t);
};
const seenText = (t: number | undefined): string => (isOnline(t) ? 'En ligne' : t ? `Vu ${since(t)}` : 'Hors ligne');
const colorWord = (p: Partie, me: string): string => (p.hasard ? 'couleurs au hasard' : colorOf(p, me) === 'white' ? 'tu as les blancs' : 'tu as les noirs');

function List({ me }: { me: string }) {
  const s = useFriends();
  const name = useName();
  const [open, setOpen] = useState<Friend>();
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 20_000);
  if (!s.loaded) {
    return <Page title="Tes amis" parent="/jouer">{s.offline && <Empty mood="inquiet" title="Pas de connexion">Je réessaie tout seul dès que le réseau revient.</Empty>}</Page>;
  }
  const people = s.links.filter((l) => l.statut !== 'fin').map((l) => friendOf(l, me));
  const asks = people.filter((f) => f.status === 'attente' && !f.mine);
  const sent = people.filter((f) => f.status === 'attente' && f.mine);
  const mates = people.filter((f) => f.status === 'amis').sort((a, b) => Number(isOnline(s.seen[b.id])) - Number(isOnline(s.seen[a.id])) || a.name.localeCompare(b.name));
  const games = Object.values(s.games);
  const dares = games.filter((p) => p.statut === 'defi' && p.par !== me);
  const running = games.filter((p) => p.statut === 'en-cours' || (p.statut === 'defi' && p.par === me))
    .sort((a, b) => Number(mineToMove(b, me)) - Number(mineToMove(a, me)) || (b.trait_a ?? 0) - (a.trait_a ?? 0));
  const answer = (id: string, oui: boolean) => attempt(() => act('ami-repondre', { ami: id, oui }));
  return (
    <Page title="Tes amis" parent="/jouer" actions={<IconButton label="Inviter quelqu’un" onClick={() => void invite(name)}><Share2 size={22} /></IconButton>}>
      {!mates.length && !asks.length && <Coach mood="content">Ajoute un ami par son pseudo Roque, puis défie-le. Il n’a pas encore l’app ? Envoie-lui ton lien.</Coach>}
      {dares.map((p) => (
        <section key={p.id} className="card ask">
          <div className="ask-top"><FriendFace name={foeName(p, me)} size={52} online={isOnline(s.seen[foeId(p, me)])} /><span className="row-main"><b>{foeName(p, me)} te défie</b><small>{cadenceOf(p)}, {colorWord(p, me)}</small></span></div>
          <div className="btns">
            <Button onClick={() => void attempt(() => act('annuler', { id: p.id }))}>Pas maintenant</Button>
            <Button kind="go" icon={<Swords size={19} />} onClick={() => void attempt(() => act('accepter', { id: p.id })).then((ok) => { if (ok) go(`/amis/partie/${p.id}`); })}>Jouer</Button>
          </div>
        </section>
      ))}
      {asks.map((f) => (
        <section key={f.id} className="card ask">
          <div className="ask-top"><FriendFace name={f.name} size={52} /><span className="row-main"><b>{f.name}</b><small>veut être ton ami</small></span></div>
          <div className="btns">
            <Button icon={<X size={19} />} onClick={() => void answer(f.id, false)}>Refuser</Button>
            <Button kind="go" icon={<Check size={19} />} onClick={() => void answer(f.id, true)}>Accepter</Button>
          </div>
        </section>
      ))}
      {running.length > 0 && (
        <>
          <div className="sect"><h2>Parties en cours</h2></div>
          <div className="list">
            {running.map((p) => {
              const mine = mineToMove(p, me);
              return (
                <button key={p.id} type="button" className="row" onClick={() => go(`/amis/partie/${p.id}`)}>
                  <FriendFace name={foeName(p, me)} online={isOnline(s.seen[foeId(p, me)])} />
                  <span className="row-main"><b>{foeName(p, me)}</b><small>{p.statut === 'defi' ? 'Défi envoyé' : `Coup ${Math.floor(listeCoups(p).length / 2) + 1}`}, {cadenceOf(p).toLowerCase()}</small></span>
                  <span className="row-end">{p.statut === 'defi' ? 'En attente' : mine ? <span className="chip go">À toi</span> : 'À son tour'}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {mates.length > 0 && (
        <>
          <div className="sect"><h2>Tes amis</h2></div>
          <div className="list">
            {mates.map((f) => (
              <button key={f.id} type="button" className="row" onClick={() => setOpen(f)}>
                <FriendFace name={f.name} online={isOnline(s.seen[f.id])} />
                <span className="row-main"><b>{f.name}</b><small>{seenText(s.seen[f.id])}</small></span>
                <span className="row-end">{f.wins + f.losses + f.draws > 0 && <span className="num" title="Vos parties : toi, puis ton ami">{score(f.wins, f.draws)} – {score(f.losses, f.draws)}</span>}<span className="chip go">Défier</span></span>
              </button>
            ))}
          </div>
        </>
      )}
      <AddForm />
      <section className="card">
        <span className="row-main"><b>Ton pseudo est {name}</b><small>Donne-le à tes amis, ou envoie-leur ton lien : il les amène ici et t’ajoute.</small></span>
        <Button wide icon={<Share2 size={19} />} onClick={() => void invite(name)}>Envoyer mon lien</Button>
      </section>
      {sent.length > 0 && (
        <>
          <div className="sect"><h2>Demandes envoyées</h2></div>
          <div className="list">
            {sent.map((f) => (
              <div key={f.id} className="row">
                <FriendFace name={f.name} />
                <span className="row-main"><b>{f.name}</b><small>N’a pas encore répondu</small></span>
                <IconButton label={`Annuler la demande à ${f.name}`} onClick={() => void attempt(() => act('ami-retirer', { ami: f.id }))}><X size={21} /></IconButton>
              </div>
            ))}
          </div>
        </>
      )}
      {open && <FriendSheet friend={people.find((f) => f.id === open.id) ?? open} onClose={() => setOpen(undefined)} />}
    </Page>
  );
}

function AddForm() {
  const [pseudo, setPseudo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!pseudo.trim()) return;
    setBusy(true); setError(undefined);
    try {
      const { amitie: l } = await act('ami-demander', { pseudo });
      toast(l?.statut === 'amis' ? 'Vous voilà amis !' : 'Demande envoyée', 'ok');
      setPseudo('');
    } catch (x) { setError(explain(x)); }
    setBusy(false);
  };
  return (
    <form className="card add" onSubmit={add}>
      <label>Ajouter un ami<span className="with-btn">
        <input value={pseudo} onChange={(e) => { setPseudo(e.target.value); setError(undefined); }} placeholder="Son pseudo Roque" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="send" maxLength={24} />
        <Button kind="go" type="submit" icon={<UserPlus size={20} />} disabled={busy || !pseudo.trim()}>Ajouter</Button>
      </span></label>
      {error && <p className="err" role="alert">{error}</p>}
    </form>
  );
}

const COLORS = [{ value: 'blanc', label: 'Blancs' }, { value: 'hasard', label: 'Au hasard' }, { value: 'noir', label: 'Noirs' }] as const;
type Colour = (typeof COLORS)[number]['value'];

function FriendSheet({ friend: f, onClose }: { friend: Friend; onClose: () => void }) {
  const seen = useFriends((s) => s.seen[f.id]);
  const [cad, setCad] = useState(() => CADENCES.find((c) => c.id === localStorage.getItem('roque-cadence')) ?? CADENCES[2]);
  const [color, setColor] = useState<Colour>('hasard');
  const [busy, setBusy] = useState(false);
  const total = f.wins + f.draws + f.losses;
  const dare = async () => {
    setBusy(true);
    localStorage.setItem('roque-cadence', cad.id);
    try {
      const { partie } = await act('defier', { ami: f.id, minutes: cad.minutes, inc: cad.inc, couleur: color });
      go(`/amis/partie/${partie!.id}`);
    } catch (e) {
      toast(explain(e), 'erreur');
      if (e instanceof Refusal && e.code === 'defi-recu' && e.partie) go(`/amis/partie/${e.partie.id}`); else setBusy(false);
    }
  };
  const drop = async () => {
    if (!confirm(`Retirer ${f.name} de tes amis ? Vos parties restent dans ta liste.`)) return;
    if (await attempt(() => act('ami-retirer', { ami: f.id }))) onClose();
  };
  return (
    <Sheet title={f.name} onClose={onClose}>
      <div className="ask-top"><FriendFace name={f.name} size={76} online={isOnline(seen)} /><span className="row-main"><b>{seenText(seen)}</b><small>{total ? `${plural(f.wins, 'victoire')}, ${plural(f.losses, 'défaite')}${f.draws ? `, ${plural(f.draws, 'nulle')}` : ''} contre ${f.name}` : 'Vous n’avez pas encore joué ensemble'}</small></span></div>
      <div className="cadences" role="radiogroup" aria-label="Temps par joueur">
        {CADENCES.map((c) => <button key={c.id} type="button" role="radio" aria-checked={c.id === cad.id} className={c.id === cad.id ? 'on' : ''} onClick={() => setCad(c)}>{cadence(c.minutes, c.inc)}</button>)}
      </div>
      <p className="center"><small>{cad.minutes === null ? 'Chacun joue quand il veut, même demain.' : cad.inc ? `${cad.minutes} minutes chacun, et ${cad.inc} secondes de plus à chaque coup.` : `${cad.minutes} minutes chacun pour toute la partie.`}</small></p>
      <Segmented label="Ta couleur" value={color} options={[...COLORS]} onChange={setColor} />
      <Button kind="go" big wide icon={<Swords size={22} />} disabled={busy} onClick={() => void dare()}>Défier {f.name}</Button>
      <Button kind="ghost" wide icon={<UserMinus size={18} />} onClick={() => void drop()}>Retirer de mes amis</Button>
    </Sheet>
  );
}

/** Arrivée par le lien d'un ami. */
export function AddFriend({ pseudo }: { pseudo: string }) {
  // Le pseudo vient de l'adresse : sans ce contrôle, un lien piégé afficherait n'importe quel message au nom de Roque.
  if (!/^[a-zA-Z0-9_-]{3,20}$/.test(pseudo)) return <Page title="Invitation" parent="/amis"><Empty title="Ce lien n’est pas valide">Demande à ton ami de te l’envoyer à nouveau.</Empty></Page>;
  return <Gate title={`Jouer contre ${pseudo}`} intro={<>{pseudo} t’invite à jouer aux échecs. Crée ton compte, c’est gratuit et sans courriel, et vous pourrez vous défier.</>}>{(me) => <Invited me={me} pseudo={pseudo} />}</Gate>;
}
function Invited({ me, pseudo }: { me: string; pseudo: string }) {
  const s = useFriends();
  const name = useName();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const link = s.links.map((l) => friendOf(l, me)).find((f) => f.name.toLowerCase() === pseudo.toLowerCase() && f.status !== 'fin');
  const self = name.toLowerCase() === pseudo.toLowerCase();
  const add = async () => {
    setBusy(true); setError(undefined);
    try { await act('ami-demander', { pseudo }); } catch (e) { if (!(e instanceof Refusal && e.code === 'deja-amis')) setError(explain(e)); }
    setBusy(false);
  };
  return (
    <div className="page">
      <Header title={pseudo} parent="/amis" />
      <main className="content welcome">
        <FriendFace name={pseudo} size={120} />
        {self ? <><h1>C’est ton propre lien</h1><p>Envoie-le à un ami : il lui permettra de t’ajouter.</p><Button kind="go" big wide icon={<Share2 size={20} />} onClick={() => void invite(name)}>Envoyer mon lien</Button></>
          : link?.status === 'amis' ? <><h1>{link.name} et toi êtes amis</h1><p>Il ne reste plus qu’à jouer.</p><Button kind="go" big wide icon={<Swords size={22} />} onClick={() => go('/amis', true)}>Lancer un défi</Button></>
          : link?.mine ? <><h1>Demande envoyée</h1><p>Dès que {link.name} accepte, vous pourrez jouer. Garde l’app ouverte : je t’avertis.</p><Button kind="go" big wide onClick={() => go('/amis', true)}>Voir mes amis</Button></>
          : <><h1>{pseudo} t’invite à jouer</h1><p>Une fois amis, vous pourrez vous défier quand vous voulez.</p>{error && <p className="err" role="alert">{error}</p>}<Button kind="go" big wide icon={<UserPlus size={22} />} disabled={busy || !s.loaded} onClick={() => void add()}>Ajouter {pseudo}</Button></>}
      </main>
    </div>
  );
}
