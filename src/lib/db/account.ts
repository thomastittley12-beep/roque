import type { SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://fvuvomfoxczwoxldybyn.supabase.co';
/** Clés publiques, faites pour être dans le navigateur : la sécurité par ligne protège les données. */
export const PUBLISHABLE = 'sb_publishable_xEfq7w0x9AK3vmzAcVuoRQ_OA-ZavqS';
const ANON_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ2dXZvbWZveGN6d294bGR5YnluIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5NjQzMjQsImV4cCI6MjExMzU0MDMyNH0.v4lRi5avIjqZzqrYyiA5Jm4vaSBfTQ0wT9xsFuCLNG8';

const KEY = 'roque-compte';
let leaving = false;
let closed: (() => void) | undefined;
/** Prévient quand le serveur ferme la session : compte supprimé ou mot de passe changé sur un autre appareil. */
export const onClosed = (f: () => void): void => { closed = f; };

let client: Promise<SupabaseClient> | undefined;
export function supabase(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then((m) => {
    const sb = m.createClient(SUPABASE_URL, PUBLISHABLE, { auth: { storageKey: KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    sb.auth.onAuthStateChange((e) => { if (e === 'SIGNED_OUT' && !leaving) closed?.(); });
    return sb;
  });
  return client;
}

/**
 * Après une panne de réseau, la bibliothèque refuse pendant une minute de renouveler une vieille session.
 * On repart alors d'un client neuf. Ne fait rien quand la session est bonne.
 */
export async function reopen(): Promise<void> {
  const mine = client;
  if (!mine || !storedSession()) return;
  const sb = await mine;
  const { data } = await sb.auth.getSession();
  if (data.session || client !== mine) return;
  client = undefined;
  void sb.auth.stopAutoRefresh();
  void sb.removeAllChannels();
}

/** Compte ouvert sur cet appareil. Connu tout de suite et sans réseau : le serveur vérifie de toute façon chaque demande. */
export function storedSession(): Session | undefined {
  try {
    const u = (JSON.parse(localStorage.getItem(KEY) ?? 'null') as { user?: { id: string; email?: string } } | null)?.user;
    return u && { userId: u.id, pseudo: u.email?.split('@')[0] ?? '' };
  } catch { return undefined; }
}

const emailOf = (pseudo: string) => `${pseudo.trim().toLowerCase()}@roque.invalid`;

const ERRORS: Record<string, string> = {
  pseudo: 'Le pseudo doit avoir de 3 à 20 caractères : lettres sans accent, chiffres, tiret ou soulignement.',
  'mot-de-passe': 'Choisis un mot de passe d’au moins 8 caractères.',
  'mot-de-passe-actuel': 'Ce n’est pas ton mot de passe actuel.',
  pris: 'Ce pseudo est déjà pris.',
  complet: 'Toutes les places sont prises. Tu peux continuer sans compte : tout reste sur ton appareil.',
  'trop-vite': 'Beaucoup de comptes viennent d’être créés. Réessaie dans une heure.',
};

async function call(body: Record<string, string>, token = ANON_JWT): Promise<void> {
  let r: Response;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/creer-compte`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE, Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Pas de connexion. Réessaie dans un instant.');
  }
  if (!r.ok) {
    const { error } = await r.json().catch(() => ({ error: '' }));
    throw new Error(ERRORS[error] ?? 'Le serveur ne répond pas comme prévu. Réessaie dans un instant.');
  }
}

export interface Session { userId: string; pseudo: string }

export async function signUp(pseudo: string, password: string): Promise<Session> {
  await call({ action: 'creer', pseudo, password });
  return signIn(pseudo, password);
}

export async function signIn(pseudo: string, password: string): Promise<Session> {
  const sb = await supabase();
  const { data, error } = await sb.auth.signInWithPassword({ email: emailOf(pseudo), password });
  if (error || !data.user) {
    throw new Error(error?.code === 'invalid_credentials' ? 'Pseudo ou mot de passe incorrect.' : 'Connexion impossible pour le moment. Réessaie dans un instant.');
  }
  return { userId: data.user.id, pseudo: pseudo.trim().toLowerCase() };
}

/** Attend, mais pas plus que ce délai. */
export const atMost = (ms: number, p: Promise<unknown>): Promise<unknown> => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

/**
 * Ferme la session de cet appareil, même si le serveur ne répond pas.
 * Hors ligne, la bibliothèque insiste 25 secondes avant d'oublier une session périmée : on n'attend pas jusque-là.
 */
export async function signOut(): Promise<void> {
  leaving = true;
  await atMost(3000, supabase().then((sb) => sb.auth.signOut({ scope: 'local' })).catch(() => undefined));
  localStorage.removeItem(KEY);
  leaving = false;
}

/* Un téléphone resté ouvert ne doit pas suffire pour prendre ou effacer un compte, qu'aucun courriel ne permet de récupérer. */

/** Le serveur vérifie le mot de passe avant d'effacer quoi que ce soit. */
export async function deleteAccount(password: string): Promise<void> {
  const sb = await supabase();
  const { data } = await sb.auth.getSession();
  if (!data.session) throw new Error('Reconnecte-toi avant de supprimer ton compte.');
  await call({ action: 'supprimer', password }, data.session.access_token);
  await signOut();
}

export async function changePassword(current: string, password: string): Promise<void> {
  if (password.length < 8) throw new Error(ERRORS['mot-de-passe']);
  const me = storedSession();
  if (!me) throw new Error('Reconnecte-toi avant de changer ton mot de passe.');
  const { auth } = await supabase();
  const known = await auth.signInWithPassword({ email: emailOf(me.pseudo), password: current });
  if (known.error) throw new Error(known.error.code === 'invalid_credentials' ? ERRORS['mot-de-passe-actuel'] : 'Vérification impossible pour le moment. Réessaie dans un instant.');
  // Le serveur revérifie « current_password » quand le projet Supabase l'exige.
  const { error } = await auth.updateUser({ password, current_password: current });
  if (error) throw new Error(error.code === 'same_password' ? 'C’est déjà ton mot de passe.' : 'Changement impossible pour le moment.');
}
