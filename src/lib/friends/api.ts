import type { Partie } from '../../../supabase/functions/jeu/regles';
import { PUBLISHABLE, SUPABASE_URL, reopen, storedSession, supabase } from '../db/account';

/** Lien entre deux personnes, avec le score de leurs parties. `a` et `b` sont rangés par identifiant. */
export interface Link {
  a: string; b: string; a_nom: string; b_nom: string;
  par: string; statut: 'attente' | 'amis' | 'fin';
  a_gagne: number; b_gagne: number; nulles: number; maj_a: string;
}
export interface Reply { partie?: Partie; amitie?: Link }

const WHY: Record<string, string> = {
  session: 'Ta session a expiré. Reconnecte-toi à la page Compte.',
  inconnu: 'Personne n’a ce pseudo. Vérifie l’orthographe avec ton ami.',
  soi: 'C’est ton propre pseudo !',
  'deja-amis': 'Vous êtes déjà amis.',
  'plus-tard': 'Pas possible aujourd’hui. Demande-lui de t’ajouter, ou réessaie demain.',
  trop: 'Tu as atteint la limite. Fais un peu de ménage d’abord.',
  'trop-vite': 'Tu as lancé beaucoup de défis. Réessaie dans une heure.',
  'pas-amis': 'Vous n’êtes plus amis.',
  demande: 'Cette demande n’existe plus.',
  introuvable: 'Cette partie n’existe plus.',
  'defi-recu': 'Ton ami t’a déjà lancé un défi.',
  defi: 'Ce défi n’est plus disponible.',
  finie: 'Cette partie est terminée.',
  illegal: 'Ce coup n’est pas permis.',
  trait: 'Ce n’est pas ton tour.',
  'trop-tard': 'La partie est lancée : tu peux seulement abandonner.',
  nulle: 'Joue encore quelques coups avant de reproposer la nulle.',
};

/** L'arbitre a répondu non. À distinguer d'une panne de réseau, après laquelle on réessaie. */
export class Refusal extends Error {
  constructor(readonly code: string, readonly partie?: Partie) { super(WHY[code] ?? 'Le serveur ne répond pas comme prévu. Réessaie dans un instant.'); }
}
export const explain = (e: unknown): string => (e instanceof Refusal ? e.message : 'Pas de connexion. Réessaie dans un instant.');

const clock = { skew: 0, rtt: Infinity, at: 0 };
/** Heure du serveur, estimée d'après la réponse la plus rapide des deux dernières minutes. */
export const serverNow = (): number => Date.now() + clock.skew;
function tune(server: number, sent: number) {
  const now = Date.now();
  const rtt = now - sent;
  if (rtt <= clock.rtt || now - clock.at > 120_000) Object.assign(clock, { skew: server + rtt / 4 - now, rtt, at: now });
}

const ENDPOINT = `${SUPABASE_URL}/functions/v1/jeu`;
/** À Montréal, à côté de la base : un tiers plus rapide que la région choisie d'office. */
const NEAR = `${ENDPOINT}?forceFunctionRegion=ca-central-1`;

export async function request(action: string, params: object = {}): Promise<Reply> {
  // Hors ligne, renouveler une vieille session peut prendre trente secondes : on n'attend pas si longtemps.
  const { data } = await Promise.race([
    (await supabase()).auth.getSession(),
    new Promise<never>((_, no) => { setTimeout(() => no(new Error('délai')), 10_000); }),
  ]);
  if (!data.session) {
    if (!storedSession()) throw new Refusal('session');
    void reopen();
    throw new Error('réseau');
  }
  const init = (): RequestInit => ({
    method: 'POST', keepalive: true, signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE, Authorization: `Bearer ${data.session!.access_token}` },
    body: JSON.stringify({ action, ...params }),
  });
  let sent = Date.now();
  let r = await fetch(NEAR, init());
  if (r.status >= 500) { sent = Date.now(); r = await fetch(ENDPOINT, init()); }
  const body = (await r.json().catch(() => ({}))) as Reply & { maintenant?: number; error?: string };
  if (body.maintenant) tune(body.maintenant, sent);
  if (r.status >= 500) throw new Error(body.error ?? `Erreur ${r.status}`);
  if (!r.ok) throw new Refusal(body.error ?? 'session', body.partie);
  return body;
}
