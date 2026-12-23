import type { SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://fvuvomfoxczwoxldybyn.supabase.co';
/** Clés publiques, faites pour être dans le navigateur : la sécurité par ligne protège les données. */
export const PUBLISHABLE = 'sb_publishable_xEfq7w0x9AK3vmzAcVuoRQ_OA-ZavqS';
const ANON_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ2dXZvbWZveGN6d294bGR5YnluIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5NjQzMjQsImV4cCI6MjExMzU0MDMyNH0.v4lRi5avIjqZzqrYyiA5Jm4vaSBfTQ0wT9xsFuCLNG8';

let client: Promise<SupabaseClient> | undefined;
export function supabase(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then((m) => m.createClient(SUPABASE_URL, PUBLISHABLE, {
    auth: { storageKey: 'roque-compte', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  }));
  return client;
}
/** Évite de charger Supabase quand aucun compte n'est utilisé sur cet appareil. */
export const hasSession = (): boolean => !!localStorage.getItem('roque-compte');

const emailOf = (pseudo: string) => `${pseudo.trim().toLowerCase()}@roque.invalid`;

const ERRORS: Record<string, string> = {
  pseudo: 'Le pseudo doit avoir de 3 à 20 caractères : lettres sans accent, chiffres, tiret ou soulignement.',
  'mot-de-passe': 'Choisis un mot de passe d’au moins 8 caractères.',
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

export async function currentSession(): Promise<Session | undefined> {
  if (!hasSession()) return undefined;
  const { data } = await (await supabase()).auth.getSession();
  const u = data.session?.user;
  return u ? { userId: u.id, pseudo: u.email?.split('@')[0] ?? '' } : undefined;
}

export async function signOut(): Promise<void> {
  await (await supabase()).auth.signOut({ scope: 'local' });
}

export async function deleteAccount(): Promise<void> {
  const sb = await supabase();
  const { data } = await sb.auth.getSession();
  if (!data.session) throw new Error('Reconnecte-toi avant de supprimer ton compte.');
  await call({ action: 'supprimer' }, data.session.access_token);
  await sb.auth.signOut({ scope: 'local' });
}

export async function changePassword(password: string): Promise<void> {
  if (password.length < 8) throw new Error(ERRORS['mot-de-passe']);
  const { error } = await (await supabase()).auth.updateUser({ password });
  if (error) throw new Error(error.code === 'same_password' ? 'C’est déjà ton mot de passe.' : 'Changement impossible pour le moment.');
}
