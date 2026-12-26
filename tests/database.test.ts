import { randomBytes, randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { fromRemote, toRemote } from '../src/lib/db/remote';
import type { GameRow } from '../src/lib/db/types';
import { ouvrirBase } from './base';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
let db: PGlite;

/** Exécute du SQL comme le ferait l'API pour une personne connectée. */
const as = (who: string | null, sql: string, args: unknown[] = [], roque = true) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt', $1, true)`, [JSON.stringify(who ? { sub: who, app_metadata: roque ? { roque: 'oui' } : {} } : {})]);
  await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`);
  return tx.query<Record<string, unknown>>(sql, args);
});

beforeAll(async () => {
  db = await ouvrirBase();
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
}, 60_000);

const insert = (at: number, score: number) => ({
  sql: `insert into public.runs (id, mode, score, at, detail, updated_at) values ('r1', 'rush3', ${score}, 1, '{}', ${at})
        on conflict (user_id, id) do update set score = excluded.score, updated_at = excluded.updated_at`,
});

describe('sécurité par ligne', () => {
  it('chacun ne voit que ses lignes', async () => {
    await as(A, insert(10, 5).sql);
    expect((await as(A, 'select * from public.runs')).rows).toHaveLength(1);
    expect((await as(B, 'select * from public.runs')).rows).toHaveLength(0);
    await as(B, "update public.runs set score = 99, updated_at = 999 where id = 'r1'");
    await as(B, "delete from public.runs where id = 'r1'");
    expect((await as(A, 'select score from public.runs')).rows[0].score).toBe(5);
  });
  it('refuse d’écrire au nom de quelqu’un d’autre', async () => {
    await expect(as(B, `insert into public.runs (user_id, id, updated_at) values ('${A}', 'x', 1)`)).rejects.toThrow(/row-level security/);
  });
  it('refuse les visiteurs et les comptes créés hors de Roque', async () => {
    await expect(as(null, 'select * from public.games')).rejects.toThrow(/permission denied/);
    expect((await as(A, 'select * from public.runs', [], false)).rows).toHaveLength(0);
    await expect(as(A, `insert into public.runs (id, updated_at) values ('y', 1)`, [], false)).rejects.toThrow(/row-level security/);
  });
  it('cache la liste des comptes', async () => {
    await expect(as(null, 'select pseudo from public.accounts')).rejects.toThrow(/permission denied/);
    await expect(as(A, 'select created_at from public.accounts')).rejects.toThrow(/permission denied/);
  });
});

describe('amis', () => {
  const C = '00000000-0000-4000-8000-00000000000c';
  const voit = async (who: string) => (await as(who, 'select pseudo from public.accounts order by pseudo')).rows.map((r) => r.pseudo);
  beforeAll(async () => {
    await db.exec(`insert into auth.users values ('${C}');
      insert into public.accounts (pseudo, nom, user_id) values ('ana', 'Ana', '${A}'), ('bob', 'bob', '${B}'), ('cloe', 'Cloe', '${C}');
      insert into public.amities (a, b, a_nom, b_nom, par, statut) values ('${A}', '${B}', 'Ana', 'bob', '${A}', 'attente');
      insert into public.parties (id, blanc, noir, blanc_nom, noir_nom, par, statut, coups) values ('00000000-0000-4000-8000-0000000000f1', '${B}', '${A}', 'bob', 'Ana', '${B}', 'en-cours', 'e2e4');`);
  });
  it('un ami n’est visible qu’une fois la demande acceptée', async () => {
    expect(await voit(A)).toEqual(['ana']);
    await db.exec(`update public.amities set statut = 'amis'`);
    expect(await voit(A)).toEqual(['ana', 'bob']);
    expect(await voit(C)).toEqual(['cloe']);
    expect((await as(C, 'select * from public.amities')).rows).toHaveLength(0);
  });
  it('une partie n’est lisible que par ses deux joueurs, et modifiable par personne', async () => {
    expect((await as(A, 'select * from public.parties')).rows).toHaveLength(1);
    expect((await as(B, 'select * from public.parties')).rows).toHaveLength(1);
    expect((await as(C, 'select * from public.parties')).rows).toHaveLength(0);
    expect((await as(A, 'select * from public.parties', [], false)).rows).toHaveLength(0);
    await expect(as(A, `update public.parties set resultat = '0-1', statut = 'finie'`)).rejects.toThrow(/permission denied/);
    await expect(as(A, `delete from public.parties`)).rejects.toThrow(/permission denied/);
    await expect(as(A, `insert into public.amities (a, b, a_nom, b_nom, par, statut) values ('${A}', '${C}', 'Ana', 'Cloe', '${A}', 'amis')`)).rejects.toThrow(/permission denied/);
    await expect(as(null, 'select * from public.parties')).rejects.toThrow(/permission denied/);
  });
  it('tient le score entre deux amis', async () => {
    await db.exec(`update public.parties set statut = 'finie', resultat = '0-1', raison = 'mat'; update public.parties set v = 9;`);
    expect((await as(B, 'select a_gagne, b_gagne, nulles from public.amities')).rows).toEqual([{ a_gagne: 1, b_gagne: 0, nulles: 0 }]);
  });
  it('ne laisse signaler que sa propre présence, à l’heure du serveur', async () => {
    await db.exec(`update public.accounts set nom = nom; alter table public.accounts disable trigger vu_maintenant; update public.accounts set vu_a = '2020-01-01'; alter table public.accounts enable trigger vu_maintenant;`);
    await as(A, `update public.accounts set vu_a = '2099-01-01' where pseudo in ('ana', 'bob')`);
    const r = (await db.query<{ pseudo: string; an: number }>('select pseudo, extract(year from vu_a)::int as an from public.accounts order by pseudo')).rows;
    expect(r.map((x) => [x.pseudo, x.an === new Date().getUTCFullYear()])).toEqual([['ana', true], ['bob', false], ['cloe', false]]);
    await expect(as(A, `update public.accounts set nom = 'ANA'`)).rejects.toThrow(/permission denied/);
  });
  it('une amitié effacée n’est pas annoncée à tout le monde', async () => {
    // Le temps réel n'applique aucun droit aux suppressions : il transmet à tous les inscrits l'identité de la ligne.
    const identite = async (t: string) => (await db.query<{ nom: string }>(`select a.attname as nom from pg_class c join pg_index i on i.indrelid = c.oid and case c.relreplident when 'i' then i.indisreplident when 'd' then i.indisprimary end
      join pg_attribute a on a.attrelid = c.oid and a.attnum = any (i.indkey) where c.oid = $1::regclass`, [`public.${t}`])).rows.map((r) => r.nom);
    expect([await identite('amities'), await identite('parties')]).toEqual([['cle'], ['id']]);
  });
  it('s’efface avec le compte', async () => {
    await db.exec(`delete from auth.users where id = '${B}'`);
    expect((await db.query('select 1 from public.amities')).rows).toHaveLength(0);
    expect((await db.query('select 1 from public.parties')).rows).toHaveLength(0);
    expect(await voit(A)).toEqual(['ana']);
    await db.exec(`insert into auth.users values ('${B}')`);
  });
});

describe('synchronisation', () => {
  it('garde la version la plus récente', async () => {
    await as(A, insert(20, 7).sql);
    await as(A, insert(15, 1).sql);
    const r = (await as(A, 'select score, updated_at from public.runs')).rows[0];
    expect(r.score).toBe(7);
    expect(Number(r.updated_at)).toBe(20);
  });
  it('fait l’aller-retour d’une partie sans rien perdre', async () => {
    const g: GameRow = {
      id: 'cc-1', source: 'chesscom', pgn: '1. e4 *', white: 'a', black: 'b', whiteElo: 800, result: '1-0', me: null, playedAt: 1766000000000, timeClass: 'rapid', updatedAt: 5,
    };
    const row = toRemote('games', g);
    const cols = Object.keys(row);
    await as(A, `insert into public.games (${cols.map((c) => `"${c}"`).join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(row));
    expect(fromRemote('games', (await as(A, 'select * from public.games')).rows[0])).toEqual(g);
  });
  it('accepte une ligne effacée', async () => {
    await as(A, `insert into public.games (id, deleted, updated_at) values ('gone', true, 1)`);
    await expect(as(A, `insert into public.games (id, updated_at) values ('vide', 1)`)).rejects.toThrow(/check/);
  });
});

describe('limites', () => {
  const D = '00000000-0000-4000-8000-00000000000d';
  const E = '00000000-0000-4000-8000-00000000000e';
  const long = 'x'.repeat(5000);
  beforeAll(async () => { await db.exec(`insert into auth.users values ('${D}'), ('${E}')`); });

  it('refuse une valeur démesurée dans chaque colonne', async () => {
    for (const [table, col, value] of [
      ['games', 'source', long], ['games', 'result', long], ['games', 'time_class', long], ['attempts', 'mode', long], ['attempts', 'themes', [long]],
      ['cards', 'kind', long], ['cards', 'solution', [long]], ['runs', 'mode', long], ['profiles', 'puzzle', { rating: long }],
    ] as const) {
      const id = table === 'profiles' ? 'me' : 'trop';
      await expect(as(D, `insert into public.${table} (id, ${col}, deleted, updated_at) values ('${id}', $1, true, 1)`, [value]), `${table}.${col}`).rejects.toThrow(/check constraint/);
    }
  });
  it('n’a plus aucune colonne de taille libre', async () => {
    // Tout ce que l'app peut écrire et dont la taille varie doit être nommé dans une contrainte.
    const libres = (await db.query<{ c: string }>(`
      select c.table_name || '.' || c.column_name as c from information_schema.columns c
      where c.table_schema = 'public' and c.table_name in ('profiles', 'games', 'reviews', 'attempts', 'cards', 'runs') and c.data_type in ('text', 'jsonb', 'ARRAY')
        and not exists (select 1 from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
          where k.contype = 'c' and k.conrelid = format('public.%I', c.table_name)::regclass and a.attname = c.column_name)`)).rows;
    expect(libres).toEqual([]);
  });
  it('accepte une longue ligne d’ouverture', async () => {
    await as(D, `insert into public.cards (id, kind, solution, updated_at) values ($1, 'ouverture', $2, 1)`, ['l'.repeat(471), Array(80).fill('e7e8q')]);
    expect((await as(D, 'select cardinality(solution) as n from public.cards')).rows).toEqual([{ n: 80 }]);
  });
  it('empêche un compte de remplir la base, sans gêner les autres', async () => {
    const def = (await db.query<{ d: string }>(`select pg_get_functiondef('public.limiter_place'::regproc) as d`)).rows[0].d;
    // Un mégaoctet au lieu de quarante : même calcul, test plus rapide.
    expect(def).toContain('40 * mo');
    await db.exec(def.replace('40 * mo', '1 * mo'));
    const gros = (n: number) => randomBytes(n * 0.75).toString('base64');
    const analyse = (qui: string, id: string, n: number, at = 1) => as(qui, `insert into public.reviews (id, review, updated_at) values ($1, $2, $3) on conflict (user_id, id) do update set review = excluded.review, updated_at = excluded.updated_at`, [id, { x: gros(n) }, at]);
    const partie = (qui: string, id: string) => as(qui, `insert into public.games (id, pgn, updated_at) values ($1, $2, 1)`, [id, gros(59_000)]);
    for (let i = 0; i < 4; i++) await analyse(D, `a${i}`, 210_000);
    // Une partie sans résumé compte aussi : une colonne vide ne doit pas annuler le calcul.
    for (let i = 0; i < 3; i++) await partie(D, `p${i}`);
    await expect(partie(D, 'p3')).rejects.toThrow(/plein/);
    await expect(analyse(D, 'a4', 200_000)).rejects.toThrow(/plein/);
    await expect(analyse(D, 'a0', 250_000, 2)).rejects.toThrow(/plein/);
    await expect(as(D, `update public.reviews set review = $1, updated_at = 3 where id = 'a1'`, [{ x: gros(250_000) }])).rejects.toThrow(/plein/);
    await analyse(E, 'a0', 200_000);
    // Effacer fait de la place.
    await as(D, `update public.reviews set review = null, deleted = true, updated_at = 4 where id = 'a0'`);
    await analyse(D, 'a4', 150_000);
    await db.exec(def);
    await partie(D, 'p3');
  });
  it('se resserre quand la base est presque pleine', async () => {
    const def = (await db.query<{ d: string }>(`select pg_get_functiondef('public.limiter_place'::regproc) as d`)).rows[0].d;
    expect(def).toContain('< 350 * mo');
    await db.exec(def.replace('< 350 * mo', '< 0').replace('2 * mo end', '0.1 * mo end'));
    await expect(as(D, `insert into public.runs (id, updated_at) values ('r', 1)`)).rejects.toThrow(/plein/);
    await as('00000000-0000-4000-8000-00000000000a', `insert into public.runs (id, updated_at) values ('petit', 1)`);
    // Un compte déjà au-dessus change encore ses lignes et en efface, comme le fait l'app, mais ne grossit plus.
    const partie = (id: string, pgn: string | null, at: number) => as(D, `insert into public.games (id, pgn, deleted, updated_at) values ($1, $2, $2::text is null, $3)
      on conflict (user_id, id) do update set pgn = excluded.pgn, deleted = excluded.deleted, updated_at = excluded.updated_at`, [id, pgn, at]);
    const { pgn } = (await as(D, `select pgn from public.games where id = 'p0'`)).rows[0] as { pgn: string };
    await partie('p0', pgn, 10);
    await expect(partie('p0', `${pgn}!`.padEnd(59_900, '+-'), 11)).rejects.toThrow(/plein/);
    await expect(partie('neuve', '1. e4 *', 11)).rejects.toThrow(/plein/);
    await expect(partie('jamais-envoyee', null, 11)).rejects.toThrow(/plein/);
    await partie('p0', null, 12);
    await as(D, `insert into public.games (id, pgn, deleted, updated_at) values ('p1', null, true, 13), ('neuve', '1. e4 *', false, 13)
      on conflict (user_id, id) do update set pgn = excluded.pgn, deleted = excluded.deleted, updated_at = excluded.updated_at`);
    expect((await as(D, `select id from public.games where not deleted order by id`)).rows.map((r) => r.id)).toEqual(['neuve', 'p2', 'p3']);
    await db.exec(def);
  });
  it('au plus soixante défis par heure et par personne', async () => {
    const defi = (par: string) => db.query(`insert into public.parties (blanc, noir, blanc_nom, noir_nom, par, statut) values ('${D}', '${E}', 'd', 'e', $1, 'annulee')`, [par]);
    for (let i = 0; i < 60; i++) await defi(D);
    await expect(defi(D)).rejects.toThrow(/trop de défis/);
    await defi(E);
    await db.exec(`update public.parties set cree_a = now() - interval '61 minutes'`);
    await defi(D);
  });
  it('ses fonctions ne s’appellent pas depuis l’app', async () => {
    const ouvertes = (await db.query<{ f: string }>(`select p.proname as f from pg_proc p where p.pronamespace = 'public'::regnamespace and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`)).rows;
    expect(ouvertes).toEqual([]);
  });
});

describe('plafond de comptes', () => {
  const inscrire = async (pseudo: string, age = '0 minutes') => {
    const id = randomUUID();
    await db.query('insert into auth.users values ($1)', [id]);
    await db.query(`insert into public.accounts (pseudo, nom, user_id, created_at) values ($1, $1, $2, now() - $3::interval)`, [pseudo, id, age]);
  };
  it('ralentit après douze comptes en une heure', async () => {
    await db.exec('delete from public.accounts');
    for (let i = 0; i < 12; i++) await inscrire(`joueur${i}`);
    await expect(inscrire('trop')).rejects.toThrow(/trop de comptes/);
  });
  it('s’arrête à cinquante', async () => {
    await db.exec(`update public.accounts set created_at = now() - interval '2 hours'`);
    for (let i = 12; i < 50; i++) await inscrire(`joueur${i}`, '1 day');
    await expect(inscrire('trop')).rejects.toThrow(/plus de place/);
  });
  it('reprend la place et le pseudo d’une inscription interrompue', async () => {
    await db.exec(`delete from public.accounts where pseudo in ('joueur0', 'joueur1')`);
    const orphelin = (age: string) => db.query(`insert into public.accounts (pseudo, nom, created_at) values ('coupe', 'coupe', now() - $1::interval)`, [age]);
    await orphelin('5 minutes');
    await expect(inscrire('coupe')).rejects.toThrow(/duplicate key/);
    await db.exec(`update public.accounts set created_at = now() - interval '11 minutes' where pseudo = 'coupe'`);
    await inscrire('coupe');
    expect((await db.query('select count(*)::int as n, count(user_id)::int as reliés from public.accounts')).rows).toEqual([{ n: 49, reliés: 49 }]);
  });
});
