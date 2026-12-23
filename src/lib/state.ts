import { create } from 'zustand';
import { setNotation } from './chess/french';
import { SETTINGS, newProfile } from './db/defaults';
import { currentSession, supabase, type Session } from './db/account';
import { get, onChange, put } from './db/local';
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
      const [sb, remote] = await Promise.all([supabase(), import('./db/remote')]);
      if (!sendOnly) await remote.pull(sb, session.userId);
      await remote.push(sb);
      useApp.setState({ sync: { status: 'ok', at: Date.now() } });
    } catch (e) {
      useApp.setState({ sync: { ...useApp.getState().sync, status: 'erreur', error: e instanceof Error ? e.message : String(e) } });
    }
  })().finally(() => { running = undefined; });
  return running;
}
export function syncSoon(ms = 2500): void {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}

export async function boot(): Promise<void> {
  const profile = await readProfile();
  useApp.setState({ profile, ready: true });
  applySettings(profile.settings);
  onChange((t) => {
    if (t === 'profile') void readProfile().then((p) => { if (p.updatedAt > useApp.getState().profile.updatedAt) { useApp.setState({ profile: p }); applySettings(p.settings); } });
    syncSoon();
  });
  addEventListener('online', () => syncSoon(200));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); void syncNow(true); } else syncSoon(500); });
  void navigator.storage?.persist?.().catch(() => undefined);
  setTimeout(() => void import('./review/service').then((m) => m.refreshReviews()).catch(() => undefined), 1500);
  try {
    const session = await currentSession();
    if (session) { useApp.setState({ session }); syncSoon(300); }
  } catch { /* hors ligne : on réessaiera au prochain démarrage */ }
}
