import type { RealtimeChannel } from '@supabase/supabase-js';
import { create } from 'zustand';
import { jouer, listeCoups, restant, trait, type Partie } from '../../../supabase/functions/jeu/regles';
import { reopen, supabase } from '../db/account';
import { go } from '../router';
import { play } from '../sound';
import { toast, useApp } from '../state';
import { Refusal, request, serverNow, type Link, type Reply } from './api';
import { cadenceOf, foeId, foeName, keepGame, mineToMove } from './game';

interface Pending { n: number; uci: string; at: number }
interface Friends {
  me?: string;
  /** Pseudo tel qu'il a été tapé, majuscules comprises. */
  name?: string;
  loaded: boolean;
  /** Le serveur nous prévient tout de suite ; sinon on lui redemande souvent. */
  live: boolean;
  offline: boolean;
  links: Link[];
  games: Record<string, Partie>;
  /** Dernier signe de vie de chaque ami. */
  seen: Record<string, number>;
  /** Mon coup déjà affiché, en route vers le serveur. */
  pending: Record<string, Pending>;
}
const EMPTY: Friends = { me: undefined, name: undefined, loaded: false, live: false, offline: false, links: [], games: {}, seen: {}, pending: {} };
export const useFriends = create<Friends>(() => EMPTY);
const now = useFriends.getState;

/* Lecture de l'état */
export interface Friend { id: string; name: string; mine: boolean; status: Link['statut']; wins: number; losses: number; draws: number }
export const friendOf = (l: Link, me: string): Friend => (l.a === me
  ? { id: l.b, name: l.b_nom, mine: l.par === me, status: l.statut, wins: l.a_gagne, losses: l.b_gagne, draws: l.nulles }
  : { id: l.a, name: l.a_nom, mine: l.par === me, status: l.statut, wins: l.b_gagne, losses: l.a_gagne, draws: l.nulles });
export const isOnline = (seen: number | undefined): boolean => seen !== undefined && serverNow() - seen < 75_000;

/** Mon pseudo, avec ses majuscules. */
export function useName(): string {
  const known = useFriends((s) => s.name);
  const typed = useApp((s) => s.profile.pseudo);
  const login = useApp((s) => s.session?.pseudo) ?? '';
  return known ?? (typed?.toLowerCase() === login ? typed! : login);
}

/** Ce qui attend une réponse de ma part : demandes, défis reçus et parties où c'est mon tour. */
export const waiting = (s: Friends): number => (s.me === undefined ? 0
  : s.links.filter((l) => l.statut === 'attente' && l.par !== s.me).length
    + Object.values(s.games).filter((p) => (p.statut === 'defi' && p.par !== s.me) || mineToMove(p, s.me!)).length);

/** La partie telle qu'elle sera quand mon coup sera arrivé. */
export function withPending(p: Partie, m: Pending | undefined, me: string): Partie {
  if (!m || m.n !== listeCoups(p).length) return p;
  try { return { ...p, ...jouer(p, me, m.n, m.uci, m.at) }; } catch { return p; }
}

/* Réception */
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const clean = (r: Partie): Partie => ({
  ...r, base_ms: num(r.base_ms), inc_ms: Number(r.inc_ms), blanc_ms: num(r.blanc_ms), noir_ms: num(r.noir_ms), trait_a: num(r.trait_a),
  debut_a: num(r.debut_a), fini_a: num(r.fini_a), v: Number(r.v), pendules: (r.pendules ?? []).map(Number),
});

/** Partie affichée en ce moment, d'après l'adresse. */
const onScreen = (): string | undefined => /^#\/amis\/partie\/([0-9a-f-]{36})/.exec(location.hash)?.[1];
const onList = (): boolean => /^#\/(amis|ajouter\/[^/]*)$/.test(location.hash);
/** Comme la liste d'amis, l'accueil montre déjà ce qui attend une réponse. */
const shown = (): boolean => onList() || /^(#\/?)?$/.test(location.hash);

function announce(old: Partie | undefined, p: Partie, me: string) {
  const here = onScreen();
  const foe = foeName(p, me);
  const see = (label: string) => ({ label, run: () => go(`/amis/partie/${p.id}`) });
  if (here === p.id) return;
  if (p.statut === 'defi' && !old && p.par !== me) {
    play('bon');
    // Après une partie, la revanche se demande sur l'écran de fin.
    const at = here && now().games[here];
    if (shown() || (at && at.statut === 'finie' && foeName(at, me) === foe)) return;
    toast(`${foe} te défie : ${cadenceOf(p).toLowerCase()}`, 'info', see('Voir'));
  } else if (old?.statut === 'defi' && p.par === me && p.statut === 'en-cours') {
    play('bon');
    const at = here && now().games[here];
    if (at && at.revanche === p.id) return;
    toast(`${foe} accepte ton défi !`, 'ok', see('Jouer'));
  } else if (old?.statut === 'defi' && p.par === me && p.raison === 'refus') toast(`${foe} ne peut pas jouer pour l’instant`);
  else if (old?.statut === 'en-cours' && p.statut === 'finie') toast(`Ta partie contre ${foe} est terminée`, 'info', see('Voir'));
  else if (old && old.coups !== p.coups && mineToMove(p, me)) { play('coup'); if (!shown()) toast(`À toi de jouer contre ${foe}`, 'info', see('Jouer')); }
}

export function receiveGame(raw: Partie): void {
  const { me, games, loaded } = now();
  if (!me || (raw.blanc !== me && raw.noir !== me)) return;
  if (raw.coups === undefined) { void fetchGame(raw.id); return; }
  const p = clean(raw);
  const old = games[p.id];
  if (old && old.v >= p.v) return;
  useFriends.setState({ games: { ...games, [p.id]: p } });
  // Un coup ou une réponse de l'ami, c'est aussi un signe de vie.
  if (loaded && old && (mineToMove(p, me) || (old.statut === 'defi' && p.par === me))) useFriends.setState({ seen: { ...now().seen, [foeId(p, me)]: serverNow() } });
  if (p.statut === 'finie') void keepGame(p, me);
  if (loaded) announce(old, p, me);
}

export function receiveLink(l: Link): void {
  const { me, links, loaded } = now();
  if (!me || (l.a !== me && l.b !== me)) return;
  const old = links.find((x) => x.a === l.a && x.b === l.b);
  if (old && Date.parse(old.maj_a) >= Date.parse(l.maj_a)) return;
  useFriends.setState({ links: [...links.filter((x) => x !== old), l] });
  if (!loaded || old?.statut === l.statut) return;
  const f = friendOf(l, me);
  if (l.statut === 'amis') void beat();
  if (l.statut === 'attente' && !f.mine) { play('bon'); if (!shown()) toast(`${f.name} veut être ton ami`, 'info', { label: 'Voir', run: () => go('/amis') }); }
  if (l.statut === 'amis' && f.mine) { play('bon'); if (!onList()) toast(`${f.name} accepte ta demande !`, 'ok', { label: 'Voir', run: () => go('/amis') }); }
}

const receive = (r: Reply | Refusal) => { if (r.partie) receiveGame(r.partie); if ('amitie' in r && r.amitie) receiveLink(r.amitie); };

/** Demande un geste à l'arbitre et range sa réponse. */
export async function act(action: string, params: object = {}): Promise<Reply> {
  try {
    const r = await request(action, params);
    receive(r);
    if (now().offline) useFriends.setState({ offline: false });
    return r;
  } catch (e) {
    if (e instanceof Refusal) receive(e); else useFriends.setState({ offline: true });
    throw e;
  }
}

/** Joue un coup : affiché tout de suite, envoyé jusqu'à ce que l'arbitre réponde. */
export async function playMove(id: string, uci: string): Promise<void> {
  const { games, pending } = now();
  if (!games[id] || pending[id]) return;
  const n = listeCoups(games[id]).length;
  useFriends.setState({ pending: { ...pending, [id]: { n, uci, at: serverNow() } } });
  for (let k = 0; now().pending[id]; k++) {
    try { await act('jouer', { id, n, uci }); break; } catch (e) {
      if (e instanceof Refusal && e.code !== 'occupe') {
        if (!['finie', 'decale'].includes(e.code)) toast(e.message, 'erreur');
        break;
      }
      await new Promise((r) => setTimeout(r, Math.min(4000, 400 * 2 ** k)));
    }
  }
  const { [id]: _, ...rest } = now().pending;
  useFriends.setState({ pending: rest });
}

export async function fetchGame(id: string): Promise<void> {
  const { data, error } = await (await supabase()).from('parties').select('*').eq('id', id).maybeSingle();
  if (error) { useFriends.setState({ offline: true }); return; }
  if (now().offline) useFriends.setState({ offline: false });
  if (data) receiveGame(data as Partie);
  else { const { [id]: _, ...rest } = now().games; useFriends.setState({ games: rest }); }
}

/** Relit tout. À l'ouverture, au retour dans l'app et après une coupure. */
export async function refresh(): Promise<void> {
  const { me } = now();
  if (!me) return;
  const sb = await supabase();
  const before = Object.values(now().games).filter((p) => p.statut === 'defi' || p.statut === 'en-cours').map((p) => p.id);
  const [links, open, done] = await Promise.all([
    sb.from('amities').select('*'),
    sb.from('parties').select('*').in('statut', ['defi', 'en-cours']),
    sb.from('parties').select('*').eq('statut', 'finie').order('fini_a', { ascending: false }).limit(40),
  ]);
  if (now().me !== me) return;
  if (links.error || open.error || done.error) { useFriends.setState({ offline: true }); return; }
  (links.data as Link[]).forEach(receiveLink);
  // Un compte supprimé emporte ses amitiés.
  useFriends.setState({ links: now().links.filter((l) => links.data.some((x) => x.a === l.a && x.b === l.b)) });
  const rows = [...open.data, ...done.data] as Partie[];
  rows.forEach(receiveGame);
  before.filter((id) => !rows.some((r) => r.id === id)).forEach((id) => void fetchGame(id));
  useFriends.setState({ loaded: true, offline: false });
}

/** Signale ma présence, puis relit celle de mes amis. */
async function beat(): Promise<void> {
  const { me } = now();
  if (!me || document.hidden) return;
  await (await supabase()).from('accounts').update({ vu_a: new Date().toISOString() }).eq('user_id', me);
  await look();
}
async function look(): Promise<void> {
  const { me } = now();
  if (!me || document.hidden) return;
  const sb = await supabase();
  const { data } = await sb.from('accounts').select('user_id, nom, vu_a');
  if (!data || now().me !== me) return;
  useFriends.setState({ name: data.find((x) => x.user_id === me)?.nom, seen: Object.fromEntries(data.map((x) => [x.user_id, Date.parse(x.vu_a)])) });
}

let stopAll: (() => void) | undefined;
export function stopFriends(): void { stopAll?.(); stopAll = undefined; useFriends.setState(EMPTY); }

export function startFriends(me: string): void {
  if (now().me === me) return;
  stopFriends();
  useFriends.setState({ me });
  let on = true;
  let ch: RealtimeChannel | undefined;
  let polled = 0;
  let flagged = 0;

  const connect = async () => {
    const sb = await supabase();
    // Sans l'identité du compte, le serveur accepterait l'abonnement sans jamais rien envoyer.
    if (!(await sb.auth.getSession()).data.session) return;
    await sb.realtime.setAuth();
    if (!on) return;
    if (ch) void sb.removeChannel(ch);
    const mine = ch = sb.channel(`amis-${me}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'parties' }, (x) => { if (x.eventType === 'DELETE') void refresh(); else receiveGame(x.new as Partie); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'amities' }, (x) => { if (x.eventType === 'DELETE') void refresh(); else receiveLink(x.new as Link); })
      .subscribe((s) => {
        if (!on || ch !== mine) return;
        useFriends.setState({ live: s === 'SUBSCRIBED' });
        if (s === 'SUBSCRIBED') void refresh();
      });
  };
  const wake = async () => {
    if (document.hidden) return;
    await reopen();
    if (!on) return;
    void beat();
    void refresh();
    if (!now().live || ch?.state !== 'joined') void connect();
  };
  /** Le temps réel est coupé : on relit tout, puis on le rebranche s'il ne revient pas seul. */
  const retry = async () => {
    if (document.hidden || now().live) return;
    await reopen();
    if (!on) return;
    await refresh();
    if (on && !now().live && !now().offline && ch?.state !== 'joining') void connect();
  };
  const tick = () => {
    if (document.hidden) return;
    const { games, live } = now();
    const t = serverNow();
    // La pendule d'un joueur est à zéro : on le fait constater par l'arbitre.
    const late = Object.values(games).find((p) => (restant(p, trait(p), t) ?? 1) < -700);
    if (late && t - flagged > 2500) { flagged = t; void act('temps', { id: late.id }).catch(() => undefined); }
    const here = onScreen();
    const p = here ? games[here] : undefined;
    if (p && (p.statut === 'defi' || p.statut === 'en-cours') && t - polled > (live ? 12_000 : 2500)) { polled = t; void fetchGame(p.id); }
  };

  void refresh().catch(() => useFriends.setState({ offline: true }));
  void connect();
  void beat();
  const timers = [setInterval(tick, 500), setInterval(() => void beat(), 45_000), setInterval(() => { if (location.hash.startsWith('#/amis')) void look(); }, 15_000), setTimeout(() => void look(), 4000), setTimeout(() => { if (!now().loaded) useFriends.setState({ offline: true }); }, 5000), setInterval(() => void retry(), 20_000)];
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', wake);
  const title = useFriends.subscribe((s) => { const n = waiting(s); document.title = n ? `(${n}) Roque` : 'Roque'; });
  stopAll = () => {
    on = false;
    timers.forEach(clearInterval);
    title();
    document.title = 'Roque';
    document.removeEventListener('visibilitychange', wake);
    removeEventListener('online', wake);
    if (ch) void supabase().then((sb) => sb.removeChannel(ch!));
  };
}
