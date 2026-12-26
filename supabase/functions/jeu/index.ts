import { createClient } from '@supabase/supabase-js';
import { Refus, abandonner, accepter, annuler, campDe, jouer, nulle, sansNulle, temps, type Partie } from './regles.ts';

/** L'arbitre : seule cette fonction écrit dans les tables « amities » et « parties ». */
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  // Le navigateur ne redemande pas la permission à chaque coup.
  'Access-Control-Max-Age': '7200',
};
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

interface Amitie { a: string; b: string; a_nom: string; b_nom: string; par: string; statut: 'attente' | 'amis' | 'fin'; maj_a: string }
type Reponse = { partie?: Partie; amitie?: Amitie };
type Corps = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const uuid = (v: unknown): string => { if (typeof v !== 'string' || !UUID.test(v)) throw new Refus('format'); return v; };
const entier = (v: unknown, min: number, max: number): number => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new Refus('format');
  return v;
};
const sur = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
const duo = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);

async function identite(req: Request): Promise<string> {
  const { data, error } = await admin.auth.getClaims((req.headers.get('Authorization') ?? '').replace(/^Bearer /, ''));
  const c = data?.claims;
  if (error || !c?.sub || c.app_metadata?.roque !== 'oui') throw new Refus('session');
  return c.sub;
}

/* Parties */
/** Une partie refusée revient avec l'erreur, pour que l'app se remette à jour. */
class RefusPartie extends Refus { constructor(code: string, readonly partie: Partie) { super(code); } }

const chercher = async (id: string): Promise<Partie | null> => sur(await admin.from('parties').select('*').eq('id', id).maybeSingle());

async function modifier(id: string, moi: string, geste: (p: Partie) => Partial<Partie>): Promise<Partie> {
  for (let essai = 0; essai < 6; essai++) {
    const p = await chercher(id);
    if (!p || !campDe(p, moi)) throw new Refus('introuvable');
    let suite: Partial<Partie>;
    try { suite = geste(p); } catch (e) { throw e instanceof Refus ? new RefusPartie(e.code, p) : e; }
    if (!Object.keys(suite).length) return p;
    const q = sur(await admin.from('parties').update({ ...suite, v: p.v + 1, maj_a: new Date().toISOString() }).eq('id', id).eq('v', p.v).select('*').maybeSingle());
    if (q) return q;
  }
  throw new Refus('occupe');
}

const liens = async (x: string, y: string): Promise<Amitie | null> => {
  const [a, b] = duo(x, y);
  return sur(await admin.from('amities').select('*').eq('a', a).eq('b', b).maybeSingle());
};

async function creer(moi: string, ami: string, blanc: string, o: { hasard: boolean; base_ms: number | null; inc_ms: number }): Promise<Partie> {
  const lien = await liens(moi, ami);
  if (lien?.statut !== 'amis') throw new Refus('pas-amis');
  const ouvertes = sur(await admin.from('parties').select('*').in('statut', ['defi', 'en-cours']).or(`blanc.eq.${moi},noir.eq.${moi}`)) as Partie[];
  const entre = ouvertes.filter((p) => p.statut === 'defi' && campDe(p, ami));
  const recu = entre.find((p) => p.par === ami);
  if (recu) throw new RefusPartie('defi-recu', recu);
  if (ouvertes.length - entre.length >= 20) throw new Refus('trop');
  // Un nouveau défi remplace celui qui attendait encore.
  for (const p of entre) await modifier(p.id, moi, (x) => (x.statut === 'defi' ? annuler(x, moi, Date.now()) : {}));
  const nom = (qui: string) => (qui === lien.a ? lien.a_nom : lien.b_nom);
  const noir = blanc === moi ? ami : moi;
  const cree = await admin.from('parties').insert({ blanc, noir, blanc_nom: nom(blanc), noir_nom: nom(noir), par: moi, ...o }).select('*').single();
  if (cree.error?.code === 'P0002') throw new Refus('trop-vite');
  return sur(cree);
}

function defier(moi: string, c: Corps): Promise<Partie> {
  const ami = uuid(c.ami);
  const base_ms = c.minutes === null ? null : entier(c.minutes, 1, 180) * 60_000;
  const inc_ms = base_ms === null ? 0 : entier(c.inc, 0, 60) * 1000;
  const hasard = c.couleur !== 'blanc' && c.couleur !== 'noir';
  const blanc = (hasard ? crypto.getRandomValues(new Uint8Array(1))[0] < 128 : c.couleur === 'blanc') ? moi : ami;
  return creer(moi, ami, blanc, { hasard, base_ms, inc_ms });
}

/** Demande une revanche, couleurs inversées, ou accepte celle de l'autre. */
async function revanche(moi: string, id: string, t: number): Promise<Partie> {
  for (let essai = 0; essai < 3; essai++) {
    const p = await chercher(id);
    if (!p || !campDe(p, moi)) throw new Refus('introuvable');
    if (p.statut !== 'finie') throw new RefusPartie('en-cours', p);
    const deja = p.revanche ? await chercher(p.revanche) : null;
    // Une revanche déjà jouée ou annulée laisse la place à une nouvelle.
    if (deja && (deja.statut === 'defi' || deja.statut === 'en-cours')) return deja.par === moi ? deja : modifier(deja.id, moi, (x) => (x.statut === 'defi' ? accepter(x, moi, t) : {}));
    let q: Partie;
    try {
      q = await creer(moi, p.blanc === moi ? p.noir : p.blanc, p.noir, { hasard: false, base_ms: p.base_ms, inc_ms: p.inc_ms });
    } catch (e) {
      // L'autre vient de demander la même revanche : vous la voulez tous les deux, elle commence.
      const r = e instanceof RefusPartie && e.code === 'defi-recu' ? e.partie : undefined;
      if (r && r.blanc === p.noir && r.base_ms === p.base_ms && r.inc_ms === p.inc_ms) return modifier(r.id, moi, (x) => (x.statut === 'defi' ? accepter(x, moi, t) : {}));
      throw e;
    }
    const lie = sur(await admin.from('parties').update({ revanche: q.id, v: p.v + 1, maj_a: new Date().toISOString() }).eq('id', id).eq('v', p.v).select('id').maybeSingle());
    if (lie) return q;
    // L'autre a demandé la sienne au même instant : on garde la sienne.
    await modifier(q.id, moi, (x) => annuler(x, moi, t));
  }
  throw new Refus('occupe');
}

/* Amis */
async function majAmitie(l: Amitie, suite: Partial<Amitie>): Promise<Amitie> {
  const r = sur(await admin.from('amities').update({ ...suite, maj_a: new Date().toISOString() }).eq('a', l.a).eq('b', l.b).eq('statut', l.statut).select('*').maybeSingle());
  if (!r) throw new Refus('occupe');
  return r;
}

async function demander(moi: string, c: Corps): Promise<Amitie> {
  const pseudo = typeof c.pseudo === 'string' ? c.pseudo.trim().replace(/^@/, '').toLowerCase() : '';
  if (!/^[a-z0-9_-]{3,20}$/.test(pseudo)) throw new Refus('inconnu');
  const lui = sur(await admin.from('accounts').select('user_id, nom').eq('pseudo', pseudo).not('user_id', 'is', null).maybeSingle());
  if (!lui) throw new Refus('inconnu');
  if (lui.user_id === moi) throw new Refus('soi');
  const l = await liens(moi, lui.user_id);
  if (l?.statut === 'amis') throw new Refus('deja-amis');
  if (l?.statut === 'attente') return l.par === moi ? l : majAmitie(l, { statut: 'amis' });
  // Un refus tient au moins un jour.
  if (l && l.par !== moi && Date.now() - Date.parse(l.maj_a) < 86_400_000) throw new Refus('plus-tard');
  const deja = await admin.from('amities').select('a', { count: 'exact', head: true }).neq('statut', 'fin').or(`a.eq.${moi},b.eq.${moi}`);
  if (deja.error || (deja.count ?? 100) >= 100) throw new Refus('trop');
  const je = sur(await admin.from('accounts').select('nom').eq('user_id', moi).maybeSingle());
  if (!je) throw new Refus('session');
  const [a, b] = duo(moi, lui.user_id);
  return sur(await admin.from('amities').upsert({
    a, b, a_nom: a === moi ? je.nom : lui.nom, b_nom: b === moi ? je.nom : lui.nom, par: moi, statut: 'attente', maj_a: new Date().toISOString(),
  }, { onConflict: 'a,b' }).select('*').single());
}

async function repondre(moi: string, c: Corps): Promise<Amitie> {
  const l = await liens(moi, uuid(c.ami));
  if (l?.statut === 'amis' && c.oui === true) return l;
  if (l?.statut !== 'attente' || l.par === moi) throw new Refus('demande');
  return majAmitie(l, c.oui === true ? { statut: 'amis' } : { statut: 'fin', par: moi });
}

async function retirer(moi: string, c: Corps): Promise<Amitie> {
  const l = await liens(moi, uuid(c.ami));
  if (!l) throw new Refus('introuvable');
  if (l.statut === 'fin') return l;
  const defis = sur(await admin.from('parties').select('id').eq('statut', 'defi').in('blanc', [l.a, l.b]).in('noir', [l.a, l.b])) as { id: string }[];
  for (const p of defis) await modifier(p.id, moi, (x) => (x.statut === 'defi' ? annuler(x, moi, Date.now()) : {}));
  return majAmitie(l, { statut: 'fin', par: moi });
}

async function agir(moi: string, c: Corps, t: number): Promise<Reponse> {
  const partie = async (geste: (p: Partie) => Partial<Partie>): Promise<Reponse> => ({ partie: await modifier(uuid(c.id), moi, geste) });
  switch (c.action) {
    case 'jouer': return partie((p) => jouer(p, moi, entier(c.n, 0, 2000), typeof c.uci === 'string' ? c.uci : '', t));
    case 'temps': return partie((p) => temps(p, moi, t));
    case 'lire': return partie(() => ({}));
    case 'defier': return { partie: await defier(moi, c) };
    case 'accepter': return partie((p) => accepter(p, moi, t));
    case 'annuler': return partie((p) => annuler(p, moi, t));
    case 'abandonner': return partie((p) => abandonner(p, moi, t));
    case 'nulle': return partie((p) => nulle(p, moi, t));
    case 'sans-nulle': return partie((p) => sansNulle(p, moi));
    case 'revanche': return { partie: await revanche(moi, uuid(c.id), t) };
    case 'ami-demander': return { amitie: await demander(moi, c) };
    case 'ami-repondre': return { amitie: await repondre(moi, c) };
    case 'ami-retirer': return { amitie: await retirer(moi, c) };
    default: throw new Refus('format');
  }
}

Deno.serve(async (req: Request) => {
  // L'heure d'arrivée : la suite du traitement n'est pas prise sur le temps du joueur.
  const t = Date.now();
  const rendre = (status: number, corps: unknown) =>
    new Response(JSON.stringify({ maintenant: Date.now(), ...(corps as object) }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return rendre(405, { error: 'format' });
  try {
    const moi = await identite(req);
    const corps = await req.json().catch(() => null);
    if (!corps || typeof corps !== 'object') throw new Refus('format');
    return rendre(200, await agir(moi, corps as Corps, t));
  } catch (e) {
    if (e instanceof Refus) return rendre(e.code === 'session' ? 401 : e.code === 'format' ? 400 : 409, { error: e.code, ...(e instanceof RefusPartie ? { partie: e.partie } : {}) });
    console.error(e instanceof Error ? e.message : e);
    return rendre(500, { error: 'serveur' });
  }
});
