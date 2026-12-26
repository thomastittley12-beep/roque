import { create } from 'zustand';
import { setNotation } from './chess/french';
import { SETTINGS, newProfile } from './db/defaults';
import { onClosed, reopen, signOut, storedSession, supabase, type Session } from './db/account';
import { age, get, kvGet, kvKeys, kvSet, onChange, put, touchAll, wipe } from './db/local';
import type { ProfileRow, Settings } from './db/types';

export type SyncStatus = 'local' | 'envoi' | 'ok' | 'attente' | 'erreur';
export interface Toast { id: number; text: string; kind: 'info' | 'ok' | 'erreur'; action?: { label: string; run: () => void } }

interface App {
  ready: boolean;
  profile: ProfileRow;
  session?: Session;
  sync: { status: SyncStatus; at?: number; error?: string };
  toasts: Toast[];
  update(patch: Partial<ProfileRow>): Promise<void>;
  set(patch: Partial<Settings>): Promise<void>;
  toast(text: string, kind?: Toast['kind'], action?: Toast['action']): void;
  dismiss(id: number): void;
}

let toastId = 0;
export const useApp = create<App>((set, getState) => ({
  ready: false,
  profile: { ...newProfile(), updatedAt: 0 },
  sync: { status: 'local' },
  toasts: [],
  async update(patch) {
    const next = { ...getState().profile, ...patch };
    set({ profile: next });
    applySettings(next.settings);
    set({ profile: await put('profile', next) });
  },
  async set(patch) {
    await getState().update({ settings: { ...getState().profile.settings, ...patch } });
  },
  toast(text, kind = 'info', action) {
    const id = ++toastId;
    set({ toasts: [...getState().toasts.slice(-2), { id, text, kind, action }] });
    setTimeout(() => getState().dismiss(id), action ? 8000 : 4000);
  },
  dismiss(id) { set({ toasts: getState().toasts.filter((t) => t.id !== id) }); },
}));

export const settings = (): Settings => useApp.getState().profile.settings;
export const toast: App['toast'] = (...a) => useApp.getState().toast(...a);

function applySettings(s: Settings) {
  setNotation(s.notation);
  const dark = s.theme === 'sombre' || (s.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'sombre' : 'clair';
  root.dataset.board = s.board;
  root.dataset.pieces = s.pieces;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#262421' : '#f4f1ea');
}

async function readProfile(): Promise<ProfileRow> {
  const saved = await get('profile', 'me');
  const base = newProfile();
  // Les réglages ajoutés plus tard prennent leur valeur par défaut.
  return saved ? { ...base, ...saved, settings: { ...SETTINGS, ...saved.settings } } : { ...base, updatedAt: 0 };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | undefined;

/** Reçoit puis envoie ; `sendOnly` va au plus court quand l'app passe en arrière-plan. Sans compte, ne fait rien. */
export function syncNow(sendOnly = false): Promise<void> {
  running ??= (async () => {
    const { session } = useApp.getState();
    if (!session) return;
    if (!navigator.onLine) { useApp.setState({ sync: { ...useApp.getState().sync, status: 'attente' } }); return; }
    useApp.setState({ sync: { ...useApp.getState().sync, status: 'envoi', error: undefined } });
    try {
      await reopen();
      const [sb, remote] = await Promise.all([supabase(), import('./db/remote')]);
      if (!sendOnly) await remote.pull(sb, session.userId);
      await remote.push(sb, session.userId);
      useApp.setState({ sync: { status: 'ok', at: Date.now() } });
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      // Serveur injoignable : rien n'est perdu, on réessaie tout seul.
      const away = /fetch|network|load failed|connection/i.test(text) || !navigator.onLine;
      useApp.setState({ sync: { ...useApp.getState().sync, status: away ? 'attente' : 'erreur', error: away ? undefined : text } });
      if (!document.hidden) syncSoon(30_000);
    }
  })().finally(() => { running = undefined; });
  return running;
}
export function syncSoon(ms = 2500): void {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}

/* À qui sont les données de cet appareil. Une session fermée ne les efface pas : sans ce nom, elles partiraient vers le compte suivant. */
const OWNER = 'proprietaire';
const FRESH = 'repartir';
/** Compte pour qui l'appareil repart de zéro ; aucun après une déconnexion. */
interface Fresh { userId?: string; pseudo?: string; isNew?: boolean }

export async function dataOwner(): Promise<string | undefined> {
  // Avant que ce nom soit noté, seuls les repères de synchro disaient quel compte était passé ici.
  return (await kvGet<string>(OWNER)) ?? (await kvKeys()).find((k) => k.startsWith('curseur:'))?.split(':')[1];
}
/** Le compte n'existe plus : ce qui reste ici peut rejoindre n'importe quel autre. */
export const freeData = (): Promise<void> => kvSet(OWNER, '');

/** Vide l'appareil, au prochain démarrage : d'ici là, une analyse en cours pourrait y réécrire une partie de l'ancien compte. */
export async function startOver(next: Fresh = {}): Promise<never> {
  const noted = kvSet(FRESH, next);
  if (!next.userId) { await signOut(); location.hash = '/'; }
  await noted;
  location.reload();
  return new Promise<never>(() => undefined);
}

export async function boot(): Promise<void> {
  let session = storedSession();
  // Un autre onglet vient de vider l'appareil : celui-ci garderait l'ancien compte en mémoire.
  const tabs = new BroadcastChannel('roque');
  tabs.onmessage = () => location.reload();
  const fresh = await kvGet<Fresh>(FRESH);
  if (fresh) {
    // L'app s'est fermée en pleine déconnexion : on la termine d'abord, sinon le compte se rouvrirait.
    if (session && session.userId !== fresh.userId) { await signOut(); session = undefined; }
    await wipe();
    tabs.postMessage(0);
    if (session) {
      await put('profile', { ...newProfile(), pseudo: fresh.pseudo, onboarded: !fresh.isNew });
      // Un compte existant a déjà son profil : il remplacera celui-ci dès la première synchro.
      if (!fresh.isNew) await age('profile', 'me');
    }
  }
  const owner = await kvGet<string>(OWNER);
  if (session && !owner) await kvSet(OWNER, session.userId);
  else if (session && session.userId !== owner) {
    // Changement de compte jamais confirmé : les données d'ici sont encore à quelqu'un d'autre, elles ne partent pas.
    session = undefined;
    void signOut();
  }
  const profile = await readProfile();
  useApp.setState({ profile, session, ready: true });
  applySettings(profile.settings);
  onChange((t) => {
    if (t === 'profile') void readProfile().then((p) => { if (p.updatedAt > useApp.getState().profile.updatedAt) { useApp.setState({ profile: p }); applySettings(p.settings); } });
    syncSoon();
  });
  // Un message qui mène ailleurs n'a plus de sens une fois qu'on y est.
  addEventListener('hashchange', () => useApp.setState({ toasts: useApp.getState().toasts.filter((t) => !t.action) }));
  addEventListener('online', () => syncSoon(200));
  onClosed(() => {
    if (!useApp.getState().session) return;
    useApp.setState({ session: undefined, sync: { status: 'local' } });
    toast('Ta session a expiré. Reconnecte-toi pour retrouver ton compte.', 'info', { label: 'Compte', run: () => { location.hash = '/compte'; } });
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); void syncNow(true); } else syncSoon(500); });
  void navigator.storage?.persist?.().catch(() => undefined);
  setTimeout(() => void import('./review/service').then((m) => m.refreshReviews()).catch(() => undefined), 1500);
  syncSoon(300);
}

/** Branche un compte sur cet appareil : ce qui s'y trouve déjà part vers le compte, sauf si c'est à quelqu'un d'autre. */
export async function joinAccount(session: Session, isNew: boolean, pseudo: string): Promise<void> {
  const owner = await dataOwner();
  if (owner && owner !== session.userId) return startOver({ userId: session.userId, pseudo, isNew });
  await kvSet(OWNER, session.userId);
  const before = useApp.getState().profile;
  await touchAll();
  if (isNew) await useApp.getState().update({ pseudo });
  else {
    // Un compte existant garde son classement et ses réglages, même si l'appareil a un profil plus récent.
    useApp.setState({ profile: { ...before, updatedAt: 1 } });
    await age('profile', 'me');
  }
  useApp.setState({ session });
  await syncNow();
  if (isNew) return;
  const p = useApp.getState().profile;
  // Le compte n'a pas répondu : enregistrer ce profil-ci, daté de maintenant, effacerait le sien.
  if (useApp.getState().sync.status !== 'ok') { useApp.setState({ profile: { ...p, onboarded: true } }); return; }
  const patch = { chesscom: p.chesscom ?? before.chesscom, lichess: p.lichess ?? before.lichess, pseudo: p.pseudo ?? pseudo, onboarded: true };
  if ((Object.keys(patch) as (keyof typeof patch)[]).some((k) => p[k] !== patch[k])) await useApp.getState().update(patch);
}
