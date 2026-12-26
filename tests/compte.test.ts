import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Plusieurs comptes sur un même appareil : les données de l'un ne doivent jamais arriver chez l'autre.
 * Le disque et le serveur sont simulés, tout le reste est le vrai code de l'app.
 */
type Ligne = Record<string, unknown> & { id: string };

const disque = new Map<string, Map<string, unknown>>();
const magasin = (t: string) => {
  const m = disque.get(t)!;
  return {
    get: async (k: string) => structuredClone(m.get(k)) as Ligne | undefined,
    getKey: async (k: string) => (m.has(k) ? k : undefined),
    getAll: async () => [...m.values()].map((v) => structuredClone(v)) as Ligne[],
    getAllKeys: async () => [...m.keys()],
    put: async (v: unknown, k?: string) => { m.set(k ?? (v as Ligne).id, structuredClone(v)); },
    clear: async () => { m.clear(); },
  };
};
vi.mock('idb', () => ({
  openDB: async () => ({
    get: (t: string, k: string) => magasin(t).get(k),
    getAll: (t: string) => magasin(t).getAll(),
    getAllKeys: (t: string) => magasin(t).getAllKeys(),
    getAllFromIndex: async (t: string, _: string, v: unknown) => (await magasin(t).getAll()).filter((r) => r.dirty === v),
    put: (t: string, v: unknown, k?: string) => magasin(t).put(v, k),
    transaction: (t: string) => ({ store: typeof t === 'string' ? magasin(t) : undefined, objectStore: magasin, done: Promise.resolve() }),
  }),
}));

/* Le serveur : chacun n'y lit et n'y écrit que ses lignes, d'après son jeton. */
const enLigne = new Map<string, Ligne[]>();
let jeton: string | undefined;
let panne = false;
let prevenir: (e: string) => void = () => undefined;
const chez = (qui: string) => [...enLigne].flatMap(([t, rows]) => rows.filter((r) => r.user_id === qui).map((r) => ({ t, ...r })));
const auth = {
  onAuthStateChange: (f: typeof prevenir) => { prevenir = f; },
  getSession: async () => ({ data: { session: jeton ? { access_token: `jeton-${jeton}` } : null } }),
  signOut: vi.fn(async () => { localStorage.removeItem('roque-compte'); jeton = undefined; prevenir('SIGNED_OUT'); }),
  signInWithPassword: vi.fn(async ({ password }: { password: string }) => ({ error: password === 'le-bon-mot' ? null : { code: 'invalid_credentials' } })),
  updateUser: vi.fn(async (_: object) => ({ error: null })),
  stopAutoRefresh: async () => undefined,
};
const tableEnLigne = (t: string) => {
  const garder: ((r: Ligne) => boolean)[] = [(r) => r.user_id === jeton];
  const q = {
    eq(c: string, v: unknown) { garder.push((r) => r[c] === v); return q; },
    gt() { return q; },
    order() { return q; },
    limit: async () => (panne ? { data: null, error: { message: 'Failed to fetch' } } : { data: (enLigne.get(t) ?? []).filter((r) => garder.every((f) => f(r))), error: null }),
  };
  return {
    select: () => q,
    upsert: async (rows: Ligne[]) => {
      if (panne) return { error: { message: 'Failed to fetch' } };
      if (rows.some((r) => r.user_id !== jeton)) return { error: { message: 'new row violates row-level security policy' } };
      const now = enLigne.get(t) ?? [];
      for (const r of rows) {
        const i = now.findIndex((x) => x.user_id === r.user_id && x.id === r.id);
        const row = { ...r, synced_at: new Date().toISOString() };
        if (i < 0) now.push(row); else if (Number(now[i].updated_at) < Number(r.updated_at)) now[i] = row;
      }
      enLigne.set(t, now);
      return { error: null };
    },
  };
};
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth, from: tableEnLigne, removeAllChannels: async () => undefined }) }));

class Canal {
  static tous: Canal[] = [];
  onmessage?: () => void;
  constructor() { Canal.tous.push(this); }
  postMessage() { Canal.tous.filter((c) => c !== this).forEach((c) => c.onmessage?.()); }
}
const reload = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  disque.clear();
  for (const t of ['profile', 'games', 'reviews', 'attempts', 'cards', 'runs', 'kv']) disque.set(t, new Map());
  enLigne.clear();
  jeton = undefined; panne = false; Canal.tous = [];
  vi.clearAllMocks();
  const local = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => local.set(k, v), removeItem: (k: string) => local.delete(k) });
  vi.stubGlobal('document', { documentElement: { dataset: {} }, querySelector: () => null, addEventListener: () => undefined, hidden: true });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('location', { reload, hash: '' });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('BroadcastChannel', Canal);
});

/** Ouvre l'app : rien ne reste en mémoire, seulement le disque. */
async function ouvrir() {
  vi.resetModules();
  const app = { ...await import('../src/lib/state'), ...await import('../src/lib/db/local'), ...await import('../src/lib/db/account') };
  await app.boot();
  return app;
}
type App = Awaited<ReturnType<typeof ouvrir>>;
const connecter = (qui: string) => {
  jeton = qui;
  localStorage.setItem('roque-compte', JSON.stringify({ user: { id: qui, email: `${qui}@roque.invalid` } }));
  return { userId: qui, pseudo: qui };
};
const expirer = () => { localStorage.removeItem('roque-compte'); jeton = undefined; prevenir('SIGNED_OUT'); };
/** Branche un compte et attend que l'app soit prête, ou qu'elle se recharge. */
const brancher = (app: App, qui: string, neuf = false) => Promise.race([
  app.joinAccount(connecter(qui), neuf, qui).then(() => 'prêt'),
  new Promise((r) => { reload.mockImplementation(() => r('rechargé')); }),
]);
const partie = (id: string) => ({ id, source: 'pgn', white: 'Ana', black: 'X', result: '1-0', me: 'white', playedAt: 1, pgn: '1. e4 *' }) as never;
const profilDe = (qui: string, rating: number) => ({ id: 'me', user_id: qui, updated_at: 1000, puzzle: { rating }, pseudo: qui, onboarded: true, synced_at: '2026-01-01T00:00:00Z' });
/** Ana utilise l'app, puis sa session expire avec une partie jamais envoyée. */
async function anaPartie(): Promise<App> {
  const app = await ouvrir();
  expect(await brancher(app, 'ana', true)).toBe('prêt');
  await app.put('games', partie('envoyee'));
  await app.syncNow();
  expirer();
  await app.put('games', partie('gardee'));
  return app;
}

describe('un appareil, plusieurs comptes', () => {
  it('les données d’une session expirée ne partent pas vers le compte suivant', async () => {
    enLigne.set('profiles', [profilDe('bob', 1500)]);
    const app = await anaPartie();
    const avant = structuredClone(chez('ana'));
    expect(await app.dataOwner()).toBe('ana');
    expect(await brancher(app, 'bob')).toBe('rechargé');
    // Une analyse encore en cours réécrit une partie d'Ana juste avant le rechargement.
    await app.put('games', partie('analyse-en-cours'));

    const apres = await ouvrir();
    expect(await apres.all('games')).toEqual([]);
    expect(await apres.dataOwner()).toBe('bob');
    await apres.syncNow();
    expect(apres.useApp.getState()).toMatchObject({ session: { userId: 'bob' }, sync: { status: 'ok' }, profile: { pseudo: 'bob', puzzle: { rating: 1500 } } });
    expect(chez('bob')).toMatchObject([{ t: 'profiles', puzzle: { rating: 1500 } }]);
    expect(chez('ana')).toEqual(avant);
  });
  it('ni vers un compte tout neuf', async () => {
    const app = await anaPartie();
    expect(await brancher(app, 'bob', true)).toBe('rechargé');
    const apres = await ouvrir();
    await apres.syncNow();
    expect(chez('bob')).toMatchObject([{ t: 'profiles', pseudo: 'bob', puzzle: { rating: 800 } }]);
    expect(apres.useApp.getState().profile.onboarded).toBe(false);
  });
  it('un changement de compte jamais confirmé ferme la session et garde les données', async () => {
    await anaPartie();
    connecter('bob');
    const apres = await ouvrir();
    await apres.syncNow();
    expect(apres.useApp.getState().session).toBeUndefined();
    await vi.waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    expect(localStorage.getItem('roque-compte')).toBeNull();
    expect((await apres.all('games')).map((g) => g.id)).toEqual(['envoyee', 'gardee']);
    expect(chez('bob')).toEqual([]);
  });
  it('la même personne qui revient retrouve tout, y compris ce qui n’était pas parti', async () => {
    const app = await anaPartie();
    expect(await brancher(app, 'ana')).toBe('prêt');
    expect(chez('ana').filter((r) => r.t === 'games').map((r) => r.id)).toEqual(['envoyee', 'gardee']);
  });
  it('se déconnecter efface tout, même une ligne écrite à la dernière seconde', async () => {
    const app = await anaPartie();
    void app.startOver();
    await app.put('games', partie('tardive'));
    await ouvrir();
    expect([...disque.values()].flatMap((m) => [...m.keys()])).toEqual([]);
  });
  it('se déconnecter ferme la session même quand le serveur ne répond pas', async () => {
    const app = await ouvrir();
    await brancher(app, 'ana', true);
    auth.signOut.mockImplementationOnce(() => new Promise(() => undefined));
    reload.mockReset();
    void app.startOver();
    await vi.advanceTimersByTimeAsync(5000);
    expect(localStorage.getItem('roque-compte')).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('fermer l’app en pleine déconnexion ne rouvre pas le compte', async () => {
    const app = await ouvrir();
    await brancher(app, 'ana', true);
    await app.put('games', partie('envoyee'));
    auth.signOut.mockImplementationOnce(() => new Promise(() => undefined));
    void app.startOver();
    await vi.waitFor(() => expect(disque.get('kv')!.has('repartir')).toBe(true));
    expect(localStorage.getItem('roque-compte')).not.toBeNull();

    const apres = await ouvrir();
    expect(apres.useApp.getState().session).toBeUndefined();
    expect(localStorage.getItem('roque-compte')).toBeNull();
    expect(await apres.all('games')).toEqual([]);
    expect(await apres.dataOwner()).toBeUndefined();
  });
  it('sans compte, ce qui est déjà là rejoint le premier compte', async () => {
    const app = await ouvrir();
    await app.put('games', partie('invite'));
    expect(await brancher(app, 'bob', true)).toBe('prêt');
    expect(chez('bob').map((r) => r.id).sort()).toEqual(['invite', 'me']);
  });
  it('après une suppression de compte, les données restent libres', async () => {
    const app = await anaPartie();
    await app.freeData();
    expect(await brancher(app, 'bob', true)).toBe('prêt');
    expect(chez('bob').map((r) => r.id).sort()).toEqual(['envoyee', 'gardee', 'me']);
  });
  it('reconnaît aussi un appareil d’avant, où le nom du compte n’était pas noté', async () => {
    const app = await anaPartie();
    disque.get('kv')!.delete('proprietaire');
    expect(await app.dataOwner()).toBe('ana');
    expect(await brancher(app, 'bob')).toBe('rechargé');
    // Session encore ouverte à la mise à jour : elle est à celui qui est là.
    disque.get('kv')!.clear();
    connecter('ana');
    expect(await (await ouvrir()).dataOwner()).toBe('ana');
  });
  it('le serveur refuse les lignes d’un autre, même si la session a changé dans un autre onglet', async () => {
    const app = await anaPartie();
    await brancher(app, 'ana');
    await app.put('games', partie('onglet'));
    jeton = 'bob';
    await app.syncNow();
    expect(app.useApp.getState().sync.status).toBe('erreur');
    expect(chez('bob')).toEqual([]);
  });
  it('vider l’appareil recharge les autres onglets', async () => {
    const app = await anaPartie();
    void app.startOver();
    await vi.waitFor(() => expect(disque.get('kv')!.has('repartir')).toBe(true));
    reload.mockClear();
    await ouvrir();
    expect(Canal.tous).toHaveLength(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('une première synchro ratée n’écrase pas le profil du compte', async () => {
    enLigne.set('profiles', [profilDe('bob', 1500)]);
    const app = await ouvrir();
    panne = true;
    expect(await brancher(app, 'bob')).toBe('prêt');
    expect(app.useApp.getState().profile.onboarded).toBe(true);
    panne = false;
    await app.syncNow();
    await vi.waitFor(() => expect(app.useApp.getState().profile.puzzle.rating).toBe(1500));
    expect(chez('bob')).toMatchObject([{ puzzle: { rating: 1500 } }]);
  });
});

describe('mot de passe', () => {
  it('ne change pas sans le mot de passe actuel', async () => {
    const app = await ouvrir();
    await expect(app.changePassword('le-bon-mot', 'nouveau-mot')).rejects.toThrow(/Reconnecte-toi/);
    connecter('ana');
    await expect(app.changePassword('mauvais-mot', 'nouveau-mot')).rejects.toThrow('Ce n’est pas ton mot de passe actuel.');
    await expect(app.changePassword('le-bon-mot', 'court')).rejects.toThrow(/8 caractères/);
    expect(auth.updateUser).not.toHaveBeenCalled();
    await app.changePassword('le-bon-mot', 'nouveau-mot');
    expect(auth.signInWithPassword).toHaveBeenLastCalledWith({ email: 'ana@roque.invalid', password: 'le-bon-mot' });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'nouveau-mot', current_password: 'le-bon-mot' });
  });
  it('part vers le serveur avec la demande de suppression, qui le vérifie', async () => {
    const app = await ouvrir();
    connecter('ana');
    const fetch = vi.fn(async (_: string, _o: RequestInit) => new Response('{"error":"mot-de-passe-actuel"}', { status: 403 }));
    vi.stubGlobal('fetch', fetch);
    await expect(app.deleteAccount('mauvais-mot')).rejects.toThrow('Ce n’est pas ton mot de passe actuel.');
    expect(JSON.parse(fetch.mock.calls[0][1].body as string)).toEqual({ action: 'supprimer', password: 'mauvais-mot' });
    expect(fetch.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer jeton-ana' });
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});
