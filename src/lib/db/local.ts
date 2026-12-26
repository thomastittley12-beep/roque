import { openDB, type IDBPDatabase } from 'idb';
import type { Table, Tables } from './types';

export const TABLES: Table[] = ['profile', 'games', 'reviews', 'attempts', 'cards', 'runs'];

let dbp: Promise<IDBPDatabase> | undefined;
export function db(): Promise<IDBPDatabase> {
  dbp ??= openDB('roque', 1, {
    upgrade(d) {
      for (const t of TABLES) d.createObjectStore(t, { keyPath: 'id' }).createIndex('dirty', 'dirty');
      d.createObjectStore('kv');
    },
    terminated() { dbp = undefined; },
  });
  return dbp;
}

type Listener = (t: Table) => void;
const listeners = new Set<Listener>();
export const onChange = (f: Listener): (() => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const emit = (t: Table) => listeners.forEach((f) => f(t));

type New<T extends Table> = Omit<Tables[T], 'updatedAt' | 'dirty'>;

/** Enregistre une ligne et la marque à envoyer. */
export async function put<T extends Table>(t: T, row: New<T>): Promise<Tables[T]> {
  const full = { ...row, updatedAt: Date.now(), dirty: 1 } as unknown as Tables[T];
  await (await db()).put(t, full);
  emit(t);
  return full;
}

export async function putMany<T extends Table>(t: T, rows: New<T>[]): Promise<void> {
  if (!rows.length) return;
  const tx = (await db()).transaction(t, 'readwrite');
  const now = Date.now();
  await Promise.all([...rows.map((r) => tx.store.put({ ...r, updatedAt: now, dirty: 1 })), tx.done]);
  emit(t);
}

/**
 * Enregistre une ligne que chaque appareil fabrique à l'identique, sauf si elle existe déjà.
 * Avec une date ancienne, la moindre modification faite ailleurs l'emporte sur elle.
 */
export async function seed<T extends Table>(t: T, row: New<T>, updatedAt: number): Promise<boolean> {
  const tx = (await db()).transaction(t, 'readwrite');
  const known = await tx.store.getKey(row.id);
  if (known === undefined) await tx.store.put({ ...row, updatedAt, dirty: 1 });
  await tx.done;
  if (known === undefined) emit(t);
  return known === undefined;
}

export async function get<T extends Table>(t: T, id: string): Promise<Tables[T] | undefined> {
  const r = await (await db()).get(t, id);
  return r && !r.deleted ? r : undefined;
}

export async function all<T extends Table>(t: T): Promise<Tables[T][]> {
  return ((await (await db()).getAll(t)) as Tables[T][]).filter((r) => !r.deleted);
}

export async function ids(t: Table): Promise<Set<string>> {
  return new Set((await (await db()).getAllKeys(t)) as string[]);
}

/** Vieillit une ligne : celle du compte, s'il en a une, l'emportera. */
export async function age(t: Table, id: string): Promise<void> {
  const d = await db();
  const r = await d.get(t, id);
  if (r) await d.put(t, { ...r, updatedAt: 1, dirty: 1 });
}

/** Effacement doux, pour que les autres appareils l'apprennent. */
export async function remove(t: Table, id: string): Promise<void> {
  const d = await db();
  const r = await d.get(t, id);
  if (!r) return;
  await d.put(t, { id, deleted: true, updatedAt: Date.now(), dirty: 1 });
  emit(t);
}

export const dirtyRows = async (t: Table): Promise<Tables[Table][]> => (await db()).getAllFromIndex(t, 'dirty', 1);
/** Nombre de lignes que le compte n'a pas encore reçues. */
export const unsent = async (): Promise<number> => (await Promise.all(TABLES.map(dirtyRows))).reduce((n, r) => n + r.length, 0);

/** Applique des lignes venues du compte ; la plus récente gagne. */
export async function applyRemote(t: Table, rows: Tables[Table][]): Promise<number> {
  if (!rows.length) return 0;
  const tx = (await db()).transaction(t, 'readwrite');
  let n = 0;
  for (const r of rows) {
    const cur = await tx.store.get(r.id);
    if (cur && cur.updatedAt >= r.updatedAt) continue;
    await tx.store.put({ ...r, dirty: 0 });
    n++;
  }
  await tx.done;
  if (n) emit(t);
  return n;
}

/** Marque comme envoyées les lignes qui n'ont pas changé depuis l'envoi. */
export async function markClean(t: Table, sent: { id: string; updatedAt: number }[]): Promise<void> {
  const tx = (await db()).transaction(t, 'readwrite');
  for (const s of sent) {
    const cur = await tx.store.get(s.id);
    if (cur && cur.updatedAt === s.updatedAt) await tx.store.put({ ...cur, dirty: 0 });
  }
  await tx.done;
}

export const kvGet = async <T,>(k: string): Promise<T | undefined> => (await db()).get('kv', k);
export const kvSet = async (k: string, v: unknown): Promise<void> => { await (await db()).put('kv', v, k); };

export const kvKeys = async (): Promise<string[]> => (await (await db()).getAllKeys('kv')) as string[];

/** Efface tout d'un seul bloc : une coupure ne peut pas laisser la moitié des données d'un compte. */
export async function wipe(): Promise<void> {
  const stores = [...TABLES, 'kv'];
  const tx = (await db()).transaction(stores, 'readwrite');
  await Promise.all([...stores.map((t) => tx.objectStore(t).clear()), tx.done]);
}

/** Marque tout comme à envoyer : utile au premier branchement d'un compte. */
export async function touchAll(): Promise<void> {
  for (const t of TABLES) {
    const tx = (await db()).transaction(t, 'readwrite');
    for (const r of (await tx.store.getAll()) as Tables[Table][]) if (r.updatedAt > 0) await tx.store.put({ ...r, dirty: 1 });
    await tx.done;
  }
}
