import { describe, expect, it } from 'vitest';
import { Refus, abandonner, accepter, annuler, jouer, listeCoups, nulle, restant, sansNulle, temps, trait, type Partie } from '../supabase/functions/jeu/regles';
import { epdOf, epdOfFen, gameEnd, legalMove, parseGame, playUci, pliesFromSans, posFromFen, uciOf, INITIAL_FEN } from '../src/lib/chess/core';
import { clockText } from '../src/lib/format';
import { mineToMove, outcomeOf, score, toGame } from '../src/lib/friends/game';
import type { Book } from '../src/lib/openings';
import { buildReview } from '../src/lib/review/analyze';

const B = 'aaaa';
const N = 'bbbb';
const T0 = 1_800_000_000_000;
const partie = (o: Partial<Partie> = {}): Partie => ({
  id: 'p', blanc: B, noir: N, blanc_nom: 'Ana', noir_nom: 'Bob', par: B, hasard: false, statut: 'en-cours', base_ms: null, inc_ms: 0, coups: '', pendules: [],
  blanc_ms: null, noir_ms: null, trait_a: T0, nulle_par: null, nulle_blanc: null, nulle_noir: null, resultat: null, raison: null, revanche: null, v: 1, cree_a: '', debut_a: T0, fini_a: null, ...o,
});
/** Joue une liste de coups, un par seconde. */
const derouler = (coups: string, o: Partial<Partie> = {}): Partie => {
  let p = partie(o);
  coups.split(' ').forEach((u, i) => { p = { ...p, ...jouer(p, trait(p) === 'blanc' ? p.blanc : p.noir, i, u, T0 + (i + 1) * 1000) }; });
  return p;
};
const code = (f: () => unknown): string => { try { f(); return 'accepté'; } catch (e) { return e instanceof Refus ? e.code : String(e); } };

describe('arbitre : les coups', () => {
  it('reconnaît le mat, le pat et le matériel insuffisant', () => {
    expect(derouler('f2f3 e7e5 g2g4 d8h4')).toMatchObject({ statut: 'finie', resultat: '0-1', raison: 'mat' });
    expect(derouler('e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6')).toMatchObject({ statut: 'finie', resultat: '1/2-1/2', raison: 'pat' });
  });
  it('annule à la troisième répétition', () => {
    const p = derouler('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1');
    expect(p.statut).toBe('en-cours');
    expect({ ...p, ...jouer(p, N, 7, 'f6g8', T0) }).toMatchObject({ statut: 'finie', raison: 'repetition', resultat: '1/2-1/2' });
  });
  it('refuse les coups illégaux, hors tour, ou d’un inconnu', () => {
    const p = derouler('e2e4');
    expect(code(() => jouer(p, N, 1, 'e7e4', T0))).toBe('illegal');
    expect(code(() => jouer(p, N, 1, 'e7e5; drop', T0))).toBe('illegal');
    expect(code(() => jouer(p, B, 1, 'd2d4', T0))).toBe('trait');
    expect(code(() => jouer(p, 'zzzz', 1, 'e7e5', T0))).toBe('absent');
    expect(code(() => jouer(p, N, 0, 'e7e5', T0))).toBe('decale');
    expect(code(() => jouer(partie({ statut: 'finie', resultat: '1-0' }), B, 0, 'e2e4', T0))).toBe('finie');
  });
  it('reconnaît un coup renvoyé après une coupure, même s’il a fini la partie', () => {
    expect(jouer(derouler('e2e4 e7e5'), N, 1, 'e7e5', T0)).toEqual({});
    expect(jouer(derouler('f2f3 e7e5 g2g4 d8h4'), N, 3, 'd8h4', T0)).toEqual({});
  });
  it('gère le roque, la prise en passant et la promotion', () => {
    expect(listeCoups(derouler('e2e4 e7e5 g1f3 g8f6 f1c4 f8c5 e1g1 e8g8')).at(-1)).toBe('e8g8');
    const p = derouler('e2e4 a7a6 e4e5 d7d5 e5d6 a6a5 d6c7 a5a4');
    expect(code(() => jouer(p, B, 8, 'c7d8', T0))).toBe('illegal');
    expect(jouer(p, B, 8, 'c7d8n', T0).coups?.endsWith('c7d8n')).toBe(true);
    expect(code(() => jouer(derouler('e2e4'), N, 1, 'e7e5q', T0))).toBe('illegal');
  });
  it('dit la même chose que l’échiquier de l’app sur des parties au hasard', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let g = 0; g < 25; g++) {
      let p = partie();
      let pos = posFromFen(INITIAL_FEN);
      const epds = [epdOf(pos)];
      for (let i = 0; i < 160 && p.statut === 'en-cours'; i++) {
        const ucis: string[] = [];
        for (const [from, dests] of pos.allDests()) for (const to of dests) ucis.push(uciOf(pos, { from, to }));
        let u = ucis[rnd(ucis.length)];
        if (!legalMove(pos, u)) u += 'q';
        p = { ...p, ...jouer(p, i % 2 ? N : B, i, u, T0 + i) };
        const r = playUci(pos, u)!;
        pos = r.pos;
        epds.push(epdOfFen(r.ply.fen));
        const end = gameEnd(pos, epds);
        expect(p.statut === 'finie').toBe(!!end);
        if (end) expect([p.raison, p.resultat]).toEqual([end.reason, end.winner === 'white' ? '1-0' : end.winner === 'black' ? '0-1' : '1/2-1/2']);
      }
    }
  });
});

describe('arbitre : les pendules', () => {
  const o = { base_ms: 60_000, inc_ms: 2000, blanc_ms: 60_000, noir_ms: 60_000 };
  it('part après le premier coup de chacun, puis décompte et incrémente', () => {
    const p = derouler('e2e4 e7e5', o);
    expect([p.blanc_ms, p.noir_ms, p.pendules]).toEqual([60_000, 60_000, [60_000, 60_000]]);
    expect(restant(p, 'blanc', p.trait_a! + 10_000)).toBe(50_000);
    expect(restant(p, 'noir', p.trait_a! + 10_000)).toBe(60_000);
    const q = { ...p, ...jouer(p, B, 2, 'g1f3', p.trait_a! + 10_300) };
    expect(q.blanc_ms).toBe(52_000);
    expect(q.pendules).toEqual([60_000, 60_000, 52_000]);
  });
  it('fait perdre au temps, ou annule si l’autre ne peut pas mater', () => {
    const p = derouler('e2e4 e7e5', o);
    expect(jouer(p, B, 2, 'g1f3', p.trait_a! + 61_000)).toMatchObject({ statut: 'finie', resultat: '0-1', raison: 'temps', blanc_ms: 0 });
    expect(temps(p, N, p.trait_a! + 59_000)).toEqual({});
    expect(temps(p, N, p.trait_a! + 60_400)).toEqual({});
    expect(temps(p, N, p.trait_a! + 60_600)).toMatchObject({ statut: 'finie', resultat: '0-1', raison: 'temps' });
    expect(temps(derouler('e2e4', o), N, T0 + 9e9)).toEqual({});
    expect(temps(derouler('e2e4 e7e5'), N, T0 + 9e9)).toEqual({});
  });
  it('compte nulle une chute au temps face à un roi seul', () => {
    const p = derouler('d2d3 a7a5 c1d2 g7g5 d2a5 f7f6 a5c7 a8a4 c7b8 a4d4 c2c3 d4f4 b8f4 d7d5 f4g5 f8h6 g5f6 e8d7 f6e7 d8c7 b1d2 h6f4 d2c4 c7d8 e7d8 f4c1 a1c1 h7h5 g2g3 d7c6 d1d2 c6c5 c1a1 c5b5 a2a3 g8h6 d2h6 b5a4 h6h5 c8g4 h5g4 a4b3 c4d2 b3c2 d2b1 c2b3 g4b4 b3c2 b4b7 c2c1 b7d5 h8f8 d8g5 c1c2 d5e6 f8d8 g5d8 c2c1', o);
    expect(p.statut).toBe('en-cours');
    expect(temps(p, N, p.trait_a! + 1e6)).toMatchObject({ statut: 'finie', resultat: '1/2-1/2', raison: 'temps-materiel' });
    // L'inverse reste une défaite : les blancs ont de quoi mater.
    const q = { ...p, ...jouer(p, B, 58, 'h2h3', p.trait_a!) };
    expect(temps(q, B, q.trait_a! + 1e6)).toMatchObject({ statut: 'finie', resultat: '1-0', raison: 'temps' });
  });
});

describe('arbitre : les gestes', () => {
  it('commence seulement quand l’autre accepte', () => {
    const d = partie({ statut: 'defi', base_ms: 300_000, trait_a: null });
    expect(code(() => accepter(d, B, T0))).toBe('defi');
    expect(accepter(d, N, T0)).toMatchObject({ statut: 'en-cours', blanc_ms: 300_000, noir_ms: 300_000, trait_a: T0 });
    expect(annuler(d, N, T0)).toMatchObject({ statut: 'annulee', raison: 'refus' });
    expect(annuler(d, B, T0)).toMatchObject({ statut: 'annulee', raison: 'annulation' });
    expect(code(() => jouer(d, B, 0, 'e2e4', T0))).toBe('finie');
  });
  it('annule sans résultat avant le premier coup de chacun, puis donne la partie', () => {
    expect(annuler(derouler('e2e4'), B, T0)).toMatchObject({ statut: 'annulee' });
    expect(abandonner(derouler('e2e4'), N, T0)).toMatchObject({ statut: 'annulee' });
    expect(code(() => annuler(derouler('e2e4 e7e5'), B, T0))).toBe('trop-tard');
    expect(abandonner(derouler('e2e4 e7e5'), N, T0)).toMatchObject({ statut: 'finie', resultat: '1-0', raison: 'abandon' });
  });
  it('conclut la nulle quand les deux sont d’accord', () => {
    let p = derouler('e2e4 e7e5');
    p = { ...p, ...nulle(p, B, T0) };
    expect(p.nulle_par).toBe(B);
    expect(nulle(p, B, T0)).toEqual({});
    expect(nulle(p, N, T0)).toMatchObject({ statut: 'finie', resultat: '1/2-1/2', raison: 'accord' });
    // Refusée, elle ne revient pas aussitôt.
    p = { ...p, ...sansNulle(p, N) };
    expect(code(() => nulle(p, B, T0))).toBe('nulle');
    p = { ...p, ...nulle(p, N, T0) };
    expect(jouer(p, B, 2, 'g1f3', T0).nulle_par).toBeNull();
    expect(code(() => nulle(derouler('e2e4'), B, T0))).toBe('nulle');
  });
});

describe('partie entre amis dans l’app', () => {
  const finie = (o: Partial<Partie> = {}) => derouler('f2f3 e7e5 g2g4 d8h4', { base_ms: 900_000, inc_ms: 10_000, blanc_ms: 900_000, noir_ms: 900_000, cree_a: '2026-12-23T22:00:00Z', ...o });
  it('se range avec les autres parties, pendules comprises', () => {
    const p = finie();
    const g = toGame(p, N);
    expect(g).toMatchObject({ id: 'ami-p', source: 'ami', white: 'Ana', black: 'Bob', result: '0-1', me: 'black', timeClass: 'rapid', timeControl: '900+10', end: 'échec et mat' });
    const back = parseGame(g.pgn);
    expect(back.plies.map((x) => x.uci)).toEqual(listeCoups(p));
    expect(back.plies.map((x) => x.clock)).toEqual(p.pendules.map((ms) => Math.round(ms / 100) / 10));
    expect(back.headers).toMatchObject({ White: 'Ana', Black: 'Bob', Result: '0-1', TimeControl: '900+10' });
  });
  it('sans limite de temps, n’invente ni pendule ni cadence', () => {
    const g = toGame(finie({ base_ms: null, blanc_ms: null, noir_ms: null, inc_ms: 0 }), B);
    expect(g.pgn).not.toContain('%clk');
    expect([g.timeClass, g.timeControl, g.me]).toEqual([undefined, undefined, 'white']);
  });
  it('sait à qui de jouer et qui a gagné', () => {
    const p = derouler('e2e4');
    expect([mineToMove(p, B), mineToMove(p, N)]).toEqual([false, true]);
    expect([outcomeOf(finie(), B), outcomeOf(finie(), N)]).toEqual(['perdu', 'gagne']);
    expect(mineToMove(finie(), B)).toBe(false);
  });
  it('affiche les pendules et le score', () => {
    expect([clockText(600_000), clockText(599_001), clockText(9_940), clockText(-50), clockText(5_400_000)]).toEqual(['10:00', '10:00', '0:09.9', '0:00.0', '1:30:00']);
    expect([score(0, 0), score(2, 0), score(0, 1), score(1, 3), score(0, 2)]).toEqual(['0', '2', '½', '2½', '1']);
  });
  it('compte une gaffe comme une gaffe, même dans une ouverture connue', () => {
    const plies = pliesFromSans(['f3', 'e5', 'g4', 'Qh4#']);
    const book = { has: () => true, name: () => undefined } as unknown as Book;
    const evals = [30, -60, -30, -99999, -100000].map((s, i) => ({ lines: [{ score: s, pv: ['e2e4', 'e7e5', 'e2e4', 'd8h4', ''].slice(i, i + 1) }], depth: 20 }));
    const r = buildReview({ startFen: INITIAL_FEN, plies, evals, opening: book });
    expect(r.moves.map((m) => m.cls)).toEqual(['theorie', 'theorie', 'gaffe', 'meilleur']);
    expect(r.accuracy.white).toBeLessThan(20);
    expect(r.accuracy.black).toBe(100);
  });
});
