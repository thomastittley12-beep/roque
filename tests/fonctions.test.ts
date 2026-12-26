import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ouvrirBase } from './base';

/*
 * Les deux fonctions du serveur ont tous les droits sur la base : ce sont elles qui décident qui peut faire quoi.
 * Leur vrai code tourne ici sur une vraie base ; seul le client Supabase est remplacé.
 */
interface Compte { id: string; email: string; password: string; roque: boolean }
type Ligne = Record<string, unknown>;
type Retour = { data: unknown; error: { code?: string; message: string } | null; count?: number };

let db: PGlite;
const comptes = new Map<string, Compte>();
/** Pannes à simuler : « table.verbe ». */
const pannes = new Set<string>();
/** Inscrit quelqu'un dans Supabase, avec ou sans la marque de Roque. */
async function inscrire(email: string, password: string, marque: { roque?: string } = {}): Promise<string> {
  const id = randomUUID();
  await db.query('insert into auth.users values ($1, $2, $3)', [id, email, marque]);
  comptes.set(id, { id, email, password, roque: marque.roque === 'oui' });
  return id;
}
const parJeton = (jeton: string) => [...comptes.values()].find((c) => `jeton-${c.id}` === jeton);

/** Assez des requêtes de Supabase pour les deux fonctions. */
function requete(table: string) {
  const args: unknown[] = [];
  const arg = (v: unknown) => `$${args.push(v)}`;
  const ou: string[] = [];
  let verbe = 'select';
  let sql = '';
  let combien: 'liste' | 'une' | 'aucune' | 'compte' = 'liste';
  const noms = (o: Ligne) => Object.keys(o).map((k) => `"${k}"`).join(', ');
  const envoyer = async (): Promise<Retour> => {
    if (pannes.has(`${table}.${verbe}`)) return { data: null, error: { message: 'panne' } };
    try {
      const { rows } = await db.query<Ligne>(`${sql || `select * from public.${table}`}${ou.length ? ` where ${ou.join(' and ')}` : ''}${verbe === 'select' || verbe === 'insert' ? '' : ' returning *'}`, args);
      if (combien === 'compte') return { data: null, error: null, count: rows.length };
      if (combien === 'liste') return { data: rows, error: null };
      return combien === 'une' && !rows.length ? { data: null, error: { code: 'PGRST116', message: 'aucune ligne' } } : { data: rows[0] ?? null, error: null };
    } catch (e) { return { data: null, error: { code: (e as { code?: string }).code, message: (e as Error).message } }; }
  };
  const q = {
    select(_: string, o?: { head?: boolean }) { if (o?.head) combien = 'compte'; return q; },
    insert(o: Ligne) { verbe = 'insert'; sql = `insert into public.${table} (${noms(o)}) values (${Object.values(o).map(arg).join(', ')}) returning *`; return q; },
    upsert(o: Ligne) {
      q.insert(o);
      sql = sql.replace(' returning *', ` on conflict (a, b) do update set ${Object.keys(o).map((k) => `"${k}" = excluded."${k}"`).join(', ')} returning *`);
      return q;
    },
    update(o: Ligne) { verbe = 'update'; sql = `update public.${table} set ${Object.entries(o).map(([k, v]) => `"${k}" = ${arg(v)}`).join(', ')}`; return q; },
    delete() { verbe = 'delete'; sql = `delete from public.${table}`; return q; },
    eq(c: string, v: unknown) { ou.push(`"${c}" = ${arg(v)}`); return q; },
    neq(c: string, v: unknown) { ou.push(`"${c}" <> ${arg(v)}`); return q; },
    not(c: string) { ou.push(`"${c}" is not null`); return q; },
    in(c: string, v: unknown[]) { ou.push(`"${c}" in (${v.map(arg).join(', ')})`); return q; },
    or(f: string) { ou.push(`(${f.split(',').map((x) => { const [c, , v] = x.split('.'); return `"${c}" = ${arg(v)}`; }).join(' or ')})`); return q; },
    maybeSingle() { combien = 'aucune'; return q; },
    single() { combien = 'une'; return q; },
    then<R>(ok: (r: Retour) => R, ko?: (e: unknown) => R) { return envoyer().then(ok, ko); },
  };
  return q;
}

const client = {
  from: requete,
  rpc: async (nom: string, args: Ligne) => {
    await db.query(`select public.${nom}($1)`, Object.values(args));
    const { rows } = await db.query<{ id: string }>('select id from auth.users');
    for (const id of comptes.keys()) if (!rows.some((r) => r.id === id)) comptes.delete(id);
    return { error: null };
  },
  auth: {
    getClaims: async (j: string) => { const c = parJeton(j); return c ? { data: { claims: { sub: c.id, app_metadata: c.roque ? { roque: 'oui' } : {} } }, error: null } : { data: null, error: { message: 'jeton' } }; },
    getUser: async (j: string) => { const c = parJeton(j); return c ? { data: { user: { id: c.id, email: c.email, app_metadata: c.roque ? { roque: 'oui' } : {} } }, error: null } : { data: { user: null }, error: { message: 'jeton' } }; },
    signInWithPassword: async ({ email, password }: Compte) => ({ error: [...comptes.values()].some((c) => c.email === email && c.password === password) ? null : { code: 'invalid_credentials' } }),
    admin: {
      createUser: async ({ email, password, app_metadata }: Compte & { app_metadata: { roque?: string } }) => {
        if (pannes.has('compte')) return { data: { user: null }, error: { status: 500, message: 'panne' } };
        if ([...comptes.values()].some((c) => c.email === email)) return { data: { user: null }, error: { status: 422, code: 'email_exists', message: 'déjà pris' } };
        return { data: { user: { id: await inscrire(email, password, app_metadata) } }, error: null };
      },
      deleteUser: async (id: string) => { await db.query('delete from auth.users where id = $1', [id]); comptes.delete(id); return { error: null }; },
    },
  },
};
vi.mock('@supabase/supabase-js', () => ({ createClient: () => client }));

const serveurs: Record<string, (r: Request) => Promise<Response>> = {};
beforeAll(async () => {
  db = await ouvrirBase();
  for (const nom of ['creer-compte', 'jeu']) {
    vi.stubGlobal('Deno', { env: { get: () => 'x' }, serve: (f: (r: Request) => Promise<Response>) => { serveurs[nom] = f; } });
    await import(/* @vite-ignore */ `../supabase/functions/${nom}/index.ts`);
  }
}, 60_000);

const envoyer = async (nom: string, corps: unknown, jeton = 'personne', methode = 'POST') => {
  const r = await serveurs[nom](new Request('http://x', { method: methode, headers: { Authorization: `Bearer ${jeton}` }, body: methode === 'POST' ? (typeof corps === 'string' ? corps : JSON.stringify(corps)) : undefined }));
  return { status: r.status, ...(await r.json().catch(() => ({})) as { error?: string; partie?: Ligne; amitie?: Ligne }) };
};
const creer = (pseudo: unknown, ...mot: unknown[]) => envoyer('creer-compte', { action: 'creer', pseudo, password: mot.length ? mot[0] : 'motdepasse' });
const jeu = (qui: string, action: string, o: object = {}) => envoyer('jeu', { action, ...o }, `jeton-${qui}`);
const places = async () => (await db.query<{ pseudo: string; user_id: string | null }>('select pseudo, user_id from public.accounts order by pseudo')).rows;
const idDe = async (pseudo: string) => (await places()).find((p) => p.pseudo === pseudo)!.user_id!;

describe('fonction creer-compte', () => {
  it('crée un compte marqué, une seule fois par pseudo', async () => {
    expect(await creer(' Marie_9 ')).toMatchObject({ status: 200 });
    expect([...comptes.values()]).toMatchObject([{ email: 'marie_9@roque.invalid', roque: true }]);
    expect(await creer('MARIE_9')).toMatchObject({ status: 409, error: 'pris' });
    expect(comptes.size).toBe(1);
  });
  it('refuse un pseudo piégé, y compris un signe étranger qui devient une lettre en minuscules', async () => {
    for (const p of ['ab', 'a'.repeat(21), 'a b c', '<b>abc', 'éric', 'a\nbc', 'abc@x', '\u212Aevin', ['abc'], { a: 1 }, null, undefined, 5]) {
      expect(await creer(p), String(p)).toMatchObject({ status: 400, error: 'pseudo' });
    }
    expect('\u212Aevin'.toLowerCase()).toBe('kevin');
    for (const m of ['court', 'x'.repeat(73), undefined, ['motdepasse']]) expect(await creer('paul', m)).toMatchObject({ status: 400, error: 'mot-de-passe' });
    for (const corps of ['', 'null', '3', '{']) expect(await envoyer('creer-compte', corps)).toMatchObject({ status: 400 });
    expect(await envoyer('creer-compte', {}, 'x', 'GET')).toMatchObject({ status: 405 });
    expect(await places()).toHaveLength(1);
  });
  it('rend la place quand la création échoue, à chaque étape', async () => {
    pannes.add('compte');
    expect(await creer('paul')).toMatchObject({ status: 500, error: 'serveur' });
    pannes.clear();
    pannes.add('accounts.update');
    expect(await creer('paul')).toMatchObject({ status: 500, error: 'serveur' });
    pannes.clear();
    expect(await places()).toHaveLength(1);
    expect(comptes.size).toBe(1);
    expect(await creer('paul')).toMatchObject({ status: 200 });
  });
  it('n’efface un compte qu’avec sa session et son mot de passe', async () => {
    await creer('lea', 'le-bon-mot');
    const jeton = `jeton-${await idDe('lea')}`;
    const effacer = (password: unknown, j = jeton) => envoyer('creer-compte', { action: 'supprimer', password }, j);
    expect(await effacer('le-bon-mot', 'faux')).toMatchObject({ status: 401, error: 'session' });
    for (const p of ['mauvais-mot', '', undefined, ['le-bon-mot']]) expect(await effacer(p), String(p)).toMatchObject({ status: 403, error: 'mot-de-passe-actuel' });
    expect(await places()).toHaveLength(3);
    expect(await effacer('le-bon-mot')).toMatchObject({ status: 200 });
    expect((await places()).map((p) => p.pseudo)).toEqual(['marie_9', 'paul']);
  });
  it('ne touche jamais au compte d’une autre app du même projet', async () => {
    const id = await inscrire('autre@exemple.com', 'motdepasse');
    expect(await envoyer('creer-compte', { action: 'supprimer', password: 'motdepasse' }, `jeton-${id}`)).toMatchObject({ status: 401, error: 'session' });
    expect(comptes.has(id)).toBe(true);
    expect(await jeu(id, 'ami-demander', { pseudo: 'paul' })).toMatchObject({ status: 401, error: 'session' });
  });
  it('reprend un pseudo réservé par l’inscription directe de Supabase, mais jamais un vrai compte', async () => {
    const intrus = await inscrire('felix@roque.invalid', 'mot-du-voleur');
    expect(await creer('Felix', 'le-bon-mot')).toMatchObject({ status: 200 });
    expect(comptes.has(intrus)).toBe(false);
    const felix = await idDe('felix');
    expect(comptes.get(felix)).toMatchObject({ password: 'le-bon-mot', roque: true });
    // Même si sa place a disparu de la liste, un compte marqué garde son mot de passe et ses données.
    await db.exec(`delete from public.accounts where pseudo = 'felix'`);
    expect(await creer('felix', 'autre-mot-de-passe')).toMatchObject({ status: 409, error: 'pris' });
    expect(comptes.get(felix)).toMatchObject({ password: 'le-bon-mot', roque: true });
    expect((await places()).map((p) => p.pseudo)).toEqual(['marie_9', 'paul']);
  });
});

describe('fonction jeu', () => {
  let marie: string; let paul: string; let zoe: string; let partie: string;
  beforeAll(async () => { await creer('Zoe'); marie = await idDe('marie_9'); paul = await idDe('paul'); zoe = await idDe('zoe'); });

  it('refuse tout sans session, et tout corps mal formé', async () => {
    for (const action of ['jouer', 'lire', 'defier', 'accepter', 'annuler', 'abandonner', 'nulle', 'sans-nulle', 'temps', 'revanche', 'ami-demander', 'ami-repondre', 'ami-retirer']) {
      expect(await envoyer('jeu', { action, id: randomUUID(), ami: marie, pseudo: 'paul' }), action).toMatchObject({ status: 401, error: 'session' });
    }
    for (const corps of ['', 'null', '3', '{', { action: 'effacer' }, { action: '__proto__' }, { action: 'lire' }, { action: 'lire', id: "' or 1=1 --" }, { action: 'defier', ami: `${marie},blanc.neq.x`, minutes: 5, inc: 0 }]) {
      expect(await envoyer('jeu', corps, `jeton-${paul}`), JSON.stringify(corps)).toMatchObject({ status: 400, error: 'format' });
    }
  });
  it('ne laisse jouer qu’entre amis, et seul l’invité peut accepter', async () => {
    expect(await jeu(marie, 'defier', { ami: paul, minutes: 5, inc: 0 })).toMatchObject({ status: 409, error: 'pas-amis' });
    expect(await jeu(marie, 'ami-demander', { pseudo: ' @PAUL ' })).toMatchObject({ status: 200, amitie: { statut: 'attente', par: marie } });
    expect(await jeu(marie, 'ami-repondre', { ami: paul, oui: true })).toMatchObject({ error: 'demande' });
    expect(await jeu(zoe, 'ami-repondre', { ami: paul, oui: true })).toMatchObject({ error: 'demande' });
    expect(await jeu(paul, 'ami-repondre', { ami: marie, oui: true })).toMatchObject({ status: 200, amitie: { statut: 'amis' } });
    expect(await jeu(marie, 'ami-demander', { pseudo: 'marie_9' })).toMatchObject({ error: 'soi' });
    for (const o of [{ minutes: 0, inc: 0 }, { minutes: 1e9, inc: 0 }, { minutes: 5, inc: -1 }, { minutes: '5', inc: 0 }, { minutes: 5.5, inc: 0 }]) expect(await jeu(marie, 'defier', { ami: paul, ...o })).toMatchObject({ error: 'format' });
    const r = await jeu(marie, 'defier', { ami: paul, minutes: 5, inc: 0, couleur: 'blanc' });
    expect(r).toMatchObject({ status: 200, partie: { blanc: marie, noir: paul, blanc_nom: 'Marie_9', statut: 'defi' } });
    partie = r.partie!.id as string;
    expect(await jeu(marie, 'accepter', { id: partie })).toMatchObject({ error: 'defi' });
  });
  it('un inconnu ne peut ni voir ni toucher une partie, à aucun moment', async () => {
    const essayer = async () => {
      for (const action of ['lire', 'accepter', 'annuler', 'abandonner', 'nulle', 'sans-nulle', 'temps', 'revanche', 'jouer']) {
        const r = await jeu(zoe, action, { id: partie, n: 0, uci: 'e2e4' });
        expect(r, action).toMatchObject({ status: 409, error: 'introuvable' });
        expect(r.partie, action).toBeUndefined();
      }
    };
    await essayer();
    expect(await jeu(paul, 'accepter', { id: partie })).toMatchObject({ status: 200, partie: { statut: 'en-cours' } });
    await essayer();
  });
  it('l’arbitre refuse de jouer à la place de l’autre ou hors des règles', async () => {
    expect(await jeu(paul, 'jouer', { id: partie, n: 0, uci: 'e2e4' })).toMatchObject({ error: 'trait' });
    expect(await jeu(marie, 'jouer', { id: partie, n: 0, uci: 'e2e5' })).toMatchObject({ error: 'illegal' });
    expect(await jeu(marie, 'jouer', { id: partie, n: -1, uci: 'e2e4' })).toMatchObject({ error: 'format' });
    expect(await jeu(marie, 'jouer', { id: partie, n: 0, uci: { toString: 'x' } })).toMatchObject({ error: 'illegal' });
    for (const [qui, n, uci] of [[marie, 0, 'f2f3'], [paul, 1, 'e7e5'], [marie, 2, 'g2g4']] as const) expect(await jeu(qui, 'jouer', { id: partie, n, uci })).toMatchObject({ status: 200 });
    expect(await jeu(paul, 'jouer', { id: partie, n: 3, uci: 'd8h4' })).toMatchObject({ status: 200, partie: { statut: 'finie', resultat: '0-1', raison: 'mat' } });
    expect(await jeu(marie, 'jouer', { id: partie, n: 4, uci: 'a2a3' })).toMatchObject({ error: 'finie' });
    expect((await db.query('select a_gagne + b_gagne as n from public.amities')).rows).toEqual([{ n: 1 }]);
  });
  it('au plus soixante défis par heure, avec une réponse claire', async () => {
    await db.query(`insert into public.parties (blanc, noir, blanc_nom, noir_nom, par, statut) select $1, $2, 'm', 'p', $1, 'annulee' from generate_series(1, 59)`, [marie, paul]);
    expect(await jeu(marie, 'defier', { ami: paul, minutes: 5, inc: 0 })).toMatchObject({ status: 409, error: 'trop-vite' });
    expect(await jeu(paul, 'defier', { ami: marie, minutes: 5, inc: 0 })).toMatchObject({ status: 200 });
  });
  it('ne lève pas une limite quand la base ne répond pas', async () => {
    const avant = client.from;
    client.from = ((t: string) => { const q = requete(t); const s = q.select; q.select = (c, o) => { if (o?.head) pannes.add('amities.select'); return s(c, o); }; return q; }) as typeof requete;
    expect(await jeu(zoe, 'ami-demander', { pseudo: 'paul' })).toMatchObject({ error: 'trop' });
    pannes.clear();
    client.from = avant;
  });
  it('un compte effacé emporte ses parties et ses amitiés', async () => {
    expect(await envoyer('creer-compte', { action: 'supprimer', password: 'motdepasse' }, `jeton-${paul}`)).toMatchObject({ status: 200 });
    expect((await db.query('select 1 from public.parties union all select 1 from public.amities')).rows).toEqual([]);
  });
});
