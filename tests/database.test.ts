import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { fromRemote, toRemote } from '../src/lib/db/remote';
import type { GameRow } from '../src/lib/db/types';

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
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    insert into auth.users values ('${A}'), ('${B}');
  `);
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
});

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

describe('plafond de comptes', () => {
  it('ralentit après douze comptes en une heure', async () => {
    await db.exec('delete from public.accounts');
    for (let i = 0; i < 12; i++) await db.query('insert into public.accounts (pseudo, nom) values ($1, $1)', [`joueur${i}`]);
    await expect(db.query(`insert into public.accounts (pseudo, nom) values ('trop', 'trop')`)).rejects.toThrow(/trop de comptes/);
  });
  it('s’arrête à cinquante', async () => {
    for (let i = 12; i < 50; i++) await db.query(`insert into public.accounts (pseudo, nom, created_at) values ($1, $1, now() - interval '1 day')`, [`joueur${i}`]).catch(async () => {
      await db.exec(`update public.accounts set created_at = now() - interval '2 hours'`);
      await db.query(`insert into public.accounts (pseudo, nom) values ($1, $1)`, [`joueur${i}`]);
    });
    await expect(db.query(`insert into public.accounts (pseudo, nom) values ('trop', 'trop')`)).rejects.toThrow(/plus de place/);
  });
});
