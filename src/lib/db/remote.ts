import type { SupabaseClient } from '@supabase/supabase-js';
import { TABLES, applyRemote, dirtyRows, kvGet, kvSet, markClean } from './local';
import type { Table, Tables } from './types';

/** Table distante et colonnes de chaque table locale. */
const REMOTE: Record<Table, { name: string; cols: string[]; batch: number }> = {
  profile: { name: 'profiles', cols: ['pseudo', 'chesscom', 'lichess', 'puzzle', 'settings', 'onboarded', 'createdAt'], batch: 1 },
  games: { name: 'games', cols: ['source', 'url', 'pgn', 'white', 'black', 'whiteElo', 'blackElo', 'result', 'me', 'playedAt', 'timeClass', 'timeControl', 'end', 'siteAccuracy', 'summary'], batch: 100 },
  reviews: { name: 'reviews', cols: ['review'], batch: 20 },
  attempts: { name: 'attempts', cols: ['puzzleId', 'mode', 'ok', 'ms', 'puzzleRating', 'delta', 'ratingAfter', 'themes', 'at'], batch: 300 },
  cards: { name: 'cards', cols: ['kind', 'fen', 'solution', 'info', 'srs'], batch: 200 },
  runs: { name: 'runs', cols: ['mode', 'score', 'at', 'detail'], batch: 200 },
};
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

type Json = Record<string, unknown>;
export function toRemote(t: Table, row: Tables[Table]): Json {
  const src = row as unknown as Json;
  const out: Json = { id: row.id, updated_at: row.updatedAt, deleted: !!row.deleted };
  for (const c of REMOTE[t].cols) out[snake(c)] = src[c] ?? null;
  return out;
}
export function fromRemote(t: Table, r: Json): Tables[Table] {
  const out: Json = { id: r.id, updatedAt: Number(r.updated_at) };
  if (r.deleted) return { ...out, deleted: true } as unknown as Tables[Table];
  for (const c of REMOTE[t].cols) {
    const v = r[snake(c)];
    if (v !== null && v !== undefined) out[c] = v;
    else if (c === 'me') out[c] = null;
  }
  return out as unknown as Tables[Table];
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * Les tables sont indépendantes : on les traite de front pour finir avant que l'app ne se ferme.
 * Chaque ligne dit à quel compte elle va : si la session n'est plus la sienne, le serveur la refuse.
 */
export const push = async (sb: SupabaseClient, userId: string): Promise<number> => sum(await Promise.all(TABLES.map(async (t) => {
  let n = 0;
  const rows = await dirtyRows(t);
  const { name, batch } = REMOTE[t];
  for (let i = 0; i < rows.length; i += batch) {
    const part = rows.slice(i, i + batch);
    const { error } = await sb.from(name).upsert(part.map((r) => ({ ...toRemote(t, r), user_id: userId })), { onConflict: 'user_id,id' });
    if (error) throw new Error(`${name} : ${error.message}`);
    await markClean(t, part);
    n += part.length;
  }
  return n;
})));

const PAGE = 200;
export const pull = async (sb: SupabaseClient, userId: string): Promise<number> => sum(await Promise.all(TABLES.map(async (t) => {
  let n = 0;
  const key = `curseur:${userId}:${t}`;
  const saved = await kvGet<string>(key);
  // Petit recouvrement : deux envois simultanés peuvent arriver dans le désordre.
  let from = saved ? new Date(Date.parse(saved) - 10_000).toISOString() : '1970-01-01T00:00:00Z';
  for (;;) {
    const { data, error } = await sb.from(REMOTE[t].name).select('*').eq('user_id', userId).gt('synced_at', from).order('synced_at').limit(PAGE);
    if (error) throw new Error(`${REMOTE[t].name} : ${error.message}`);
    n += await applyRemote(t, data.map((r) => fromRemote(t, r)));
    if (data.length) {
      from = data[data.length - 1].synced_at;
      await kvSet(key, from);
    }
    if (data.length < PAGE) break;
  }
  return n;
})));
