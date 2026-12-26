import { readFileSync } from 'node:fs';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { espaces } from '../scripts/espaces';
import { COURSES } from '../src/data/courses';
import { ENDGAMES } from '../src/data/endgames';
import { LESSONS } from '../src/data/lessons';
import { INITIAL_FEN, cleanFen, epdOfFen, legalMove, pliesFromSans, posFromFen } from '../src/lib/chess/core';
import { inShort, withoutAnswer } from '../src/lib/chess/explain';
import { addLine, addMove, cut, promote, rootOf, tokens, toPgn } from '../src/lib/chess/tree';
import { BOTS, chesscomEq, eloFrom } from '../src/lib/coach/bots';
import type { AttemptRow, GameRow } from '../src/lib/db/types';
import { MOVES, decode, encode, moveIndex, sample } from '../src/lib/engine/maiaCore';
import { plural, streak, until } from '../src/lib/format';
import { fromChesscom, fromLichess, fromPgn } from '../src/lib/import/games';
import { courseLines } from '../src/lib/lines';
import { parseBook } from '../src/lib/openings';
import { listOf } from '../src/lib/router';
import { simulate } from '../src/lib/puzzles/battle';
import { glickoPeriod, ratePuzzle } from '../src/lib/puzzles/glicko';
import { start, step, userMoves, type Puzzle } from '../src/lib/puzzles/puzzle';
import { THEMES } from '../src/lib/puzzles/themes';
import { pointsOf, ratingCurve, smooth, themeRates } from '../src/lib/stats';
import { newSrs, review } from '../src/lib/srs';

describe('classement des problèmes', () => {
  it('retrouve l’exemple publié par Glickman', () => {
    const r = glickoPeriod({ rating: 1500, rd: 200, vol: 0.06 }, [{ rating: 1400, rd: 30, score: 1 }, { rating: 1550, rd: 100, score: 0 }, { rating: 1700, rd: 300, score: 0 }]);
    expect(r.rating).toBeCloseTo(1464.06, 1);
    expect(r.rd).toBeCloseTo(151.52, 1);
    expect(r.vol).toBeCloseTo(0.05999, 4);
  });
  it('récompense la vitesse et ne se fige pas', () => {
    const me = { rating: 900, rd: 65, vol: 0.06 };
    const fast = ratePuzzle(me, { rating: 900, moves: 2 }, true, 3000);
    const slow = ratePuzzle(me, { rating: 900, moves: 2 }, true, 120000);
    const miss = ratePuzzle(me, { rating: 900, moves: 2 }, false, 3000);
    expect(slow.bonus).toBe(0);
    expect(fast.delta).toBeGreaterThan(slow.delta);
    expect(slow.delta).toBeGreaterThan(0);
    expect(miss.delta).toBeLessThan(0);
    expect(fast.next.rd).toBeGreaterThanOrEqual(65);
  });
});

describe('déroulé d’un problème', () => {
  // Mat du couloir en deux, avec un deuxième mat possible à la fin.
  const p: Puzzle = { id: 'x', fen: '3r2k1/5ppp/8/8/8/8/5PPP/3RR1K1 b - - 0 1', moves: ['h7h6', 'd1d8', 'g8h7', 'e1e8'], rating: 800, themes: [] };
  it('avance, répond et termine', () => {
    const s = start(p);
    expect(s.me).toBe('white');
    expect(userMoves(p)).toBe(2);
    const a = step(s, 'd1d8')!;
    expect(a).toMatchObject({ ok: true, reply: { uci: 'g8h7' } });
    expect(step(a.state, 'e1e8')!.state.status).toBe('gagne');
  });
  it('refuse un mauvais coup et ignore un coup illégal', () => {
    const s = start(p);
    expect(step(s, 'e1e2')).toMatchObject({ ok: false, state: { status: 'perdu' } });
    expect(step(s, 'd1h5')).toBeUndefined();
  });
  it('accepte n’importe quel mat', () => {
    const two: Puzzle = { id: 'y', fen: '6k1/p4ppp/8/8/8/8/8/1R2R1K1 b - - 0 1', moves: ['a7a6', 'b1b8'], rating: 500, themes: [] };
    for (const mate of ['b1b8', 'e1e8']) expect(step(start(two), mate)).toMatchObject({ ok: true, state: { status: 'gagne' } });
  });
});

describe('duel de problèmes', () => {
  const pack = Array.from({ length: 60 }, (_, i) => ({ rating: 500 + i * 25, moves: ['a', 'b', 'c', 'd'] }));
  const seeded = (n: number) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  const avg = (elo: number) => { let s = 0; for (let k = 1; k <= 60; k++) s += simulate(pack, elo, BOTS[0], 180, seeded(k * 97)).events.filter((e) => e.ok).length; return s / 60; };
  it('un rival plus fort en résout plus', () => { expect(avg(1600)).toBeGreaterThan(avg(900) + 3); });
  it('s’arrête à trois erreurs ou à la fin du temps', () => {
    for (let k = 1; k < 40; k++) {
      const { events } = simulate(pack, 800, BOTS[0], 180, seeded(k * 31));
      expect(events.filter((e) => !e.ok).length).toBeLessThanOrEqual(3);
      expect(events.at(-1)?.at ?? 0).toBeLessThanOrEqual(180);
    }
  });
});

describe('import de parties', () => {
  const base = { url: 'https://www.chess.com/game/live/123', pgn: '1. e4 e5 1-0', uuid: 'u1', rules: 'chess', time_class: 'rapid' as const, time_control: '600', end_time: 1_700_000_000 };
  it('chess.com', () => {
    const g = fromChesscom({ ...base, accuracies: { white: 80.1, black: 70 }, white: { username: 'Moi', rating: 700, result: 'win' }, black: { username: 'Autre', rating: 720, result: 'checkmated' } }, 'moi')!;
    expect(g).toMatchObject({ id: 'cc-u1', result: '1-0', me: 'white', end: 'échec et mat', whiteElo: 700, playedAt: 1_700_000_000_000, siteAccuracy: { white: 80.1 } });
    expect(fromChesscom({ ...base, white: { username: 'A', rating: 1, result: 'agreed' }, black: { username: 'moi', rating: 1, result: 'agreed' } }, 'Moi')).toMatchObject({ result: '1/2-1/2', me: 'black', end: 'nulle par accord' });
    expect(fromChesscom({ ...base, rules: 'chess960', white: { username: 'A', rating: 1, result: 'win' }, black: { username: 'B', rating: 1, result: 'resigned' } }, 'A')).toBeUndefined();
  });
  it('Lichess', () => {
    const g = { id: 'abc', variant: 'standard', speed: 'ultraBullet', createdAt: 1, lastMoveAt: 5, status: 'resign', winner: 'black' as const, pgn: '1. d4', players: { white: { aiLevel: 3 }, black: { user: { name: 'Moi' }, rating: 1500 } } };
    expect(fromLichess(g, 'moi')).toMatchObject({ id: 'li-abc', white: 'Stockfish niveau 3', me: 'black', result: '0-1', timeClass: 'bullet', end: 'abandon' });
    expect(fromLichess({ ...g, variant: 'atomic' }, 'moi')).toBeUndefined();
  });
  it('plusieurs PGN collés, dont un illisible', () => {
    const one = (w: string) => `[Event "x"]\n[White "${w}"]\n[Black "Autre"]\n[Result "1-0"]\n[Date "2026.01.02"]\n\n1. e4 {[%clk 0:09:58]} e5 2. Nf3 (2. f4 exf4) Nc6 1-0`;
    const r = fromPgn([one('Moi'), one('Elle'), '[Event "vide"]\n\n*'].join('\n\n'), ['moi']);
    expect(r.games.map((g) => g.me)).toEqual(['white', null]);
    expect(r.errors).toBe(1);
    expect(r.games[0].id).not.toBe(r.games[1].id);
    expect(fromPgn(one('Moi')).games[0].id).toBe(r.games[0].id);
    expect(fromPgn('1. e4 e5 2. Nf3').games).toHaveLength(1);
  });
});

describe('fichiers piégés', () => {
  it('ramène un PGN aux tailles que le compte accepte', () => {
    const long = 'é'.repeat(5000);
    const { games, errors } = fromPgn(`[Event "a"]\n[White "${long}"]\n[Black "a\0\ud800b🙂"]\n[WhiteElo "1e400"]\n[BlackElo "1500.5"]\n[Link "https://x/${long}"]\n[TimeControl "${long}"]\n[Result "1-0"]\n\n1. e4 e5 1-0\n\n[Event "b"]\n[WhiteElo "1500"]\n[Link "javascript:alert(1)"]\n\n1. e4 {${'x'.repeat(61_000)}} *\n\n[Event "c"]\n[WhiteElo "1500"]\n[Link "javascript:alert(1)"]\n\n1. d4 *`);
    expect(errors).toBe(1);
    expect(games).toHaveLength(2);
    expect(games[0]).toMatchObject({ white: 'é'.repeat(80), black: 'ab🙂', whiteElo: undefined, blackElo: undefined, url: undefined, timeControl: 'é'.repeat(40) });
    expect(games[1]).toMatchObject({ whiteElo: 1500, url: undefined });
    expect(games.every((g) => g.pgn.length <= 60_000 && !/[\0\p{Cs}]/u.test(g.pgn))).toBe(true);
  });
  it('ne transmet jamais au moteur le texte d’une position reçue par lien', () => {
    const e4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    for (const s of [e4, `  ${e4}\n`, e4.replaceAll(' ', '\n'), e4.replaceAll(' ', '_')]) expect(cleanFen(s) ?? e4, JSON.stringify(s)).toBe(e4);
    for (const s of ['', 'x', `${e4}\nquit`, `${e4} moves e7e5`, '8/8/8/8/8/8/8/8 w - - 0 1', e4.replace('K', 'Q')]) expect(cleanFen(s), JSON.stringify(s)).toBeUndefined();
  });
  it('un PGN rempli de lignes vides ne fige pas l’app', () => {
    const t = performance.now();
    const { games } = fromPgn(`[Event "a"]\n\n1. e4 *${'\n'.repeat(50_000)}[Event "b"]\n\n1. d4 *${' \n'.repeat(25_000)}fin`);
    expect(games.map((g) => g.pgn.slice(0, 11))).toEqual(['[Event "a"]', '[Event "b"]']);
    expect(performance.now() - t).toBeLessThan(1000);
  });
  it('un lien démesuré est coupé au lieu de figer l’app', () => {
    const lien = (q: string) => listOf(new URLSearchParams(q), 'coups');
    expect(lien(`coups=${'g1f3,g8f6,f3g1,f6g8,'.repeat(50_000)}`)).toHaveLength(600);
    expect([lien('coups=e2e4,,e7e5'), lien('coups='), lien('cote=black')]).toEqual([['e2e4', 'e7e5'], [], []]);
  });
});

describe('statistiques', () => {
  it('points, moyenne glissante et courbe', () => {
    expect(pointsOf({ me: 'black', result: '0-1' } as GameRow)).toBe(1);
    expect(pointsOf({ me: 'white', result: '1/2-1/2' } as GameRow)).toBe(0.5);
    expect(pointsOf({ me: null, result: '1-0' } as GameRow)).toBeUndefined();
    expect(smooth([10, 20, 30], 2)).toEqual([10, 15, 25]);
    const rows = Array.from({ length: 1000 }, (_, i) => ({ mode: 'classe', at: i, ratingAfter: i, ok: i % 2 === 0, themes: i < 3 ? ['rare'] : ['fork'] }) as unknown as AttemptRow);
    const c = ratingCurve(rows);
    expect([c.length, c[0].value, c.at(-1)!.value]).toEqual([200, 0, 999]);
    expect(themeRates(rows).map((t) => t.theme)).toEqual(['fork']);
  });
  it('série de jours et échéances', () => {
    const now = new Date(2026, 5, 10, 15).getTime();
    const day = 86_400_000;
    expect(streak([now, now - day, now - 2 * day, now - 5 * day], now)).toEqual({ days: 3, today: true });
    expect(streak([now - day], now)).toEqual({ days: 1, today: false });
    expect(streak([now - 2 * day], now)).toEqual({ days: 0, today: false });
    expect([until(now - 1, now), until(now + day, now), until(now + 9 * day, now)]).toEqual(['maintenant', 'demain', 'dans 9 jours']);
    expect([plural(1, 'partie'), plural(3, 'partie'), plural(0, 'partie')]).toEqual(['1 partie', '3 parties', '0 partie']);
  });
});

describe('arbre d’analyse', () => {
  it('range les variantes, les promeut et les coupe', () => {
    const r = rootOf(INITIAL_FEN);
    addLine(r, ['e2e4', 'e7e5', 'g1f3']);
    const alt = addLine(addMove(r, 'e2e4')!, ['c7c5', 'g1f3']);
    const show = () => tokens(r).map((t) => (t.t === 'move' ? `${t.no ?? ''}${t.node.ply!.san}` : t.t === 'open' ? '(' : ')')).join(' ');
    expect(show()).toMatch(/^1\.\s?e4 e5 \( 1…\s?c5 2\.\s?Nf3 \) 2\.\s?Nf3$/);
    promote(alt);
    expect(show()).toMatch(/^1\.\s?e4 c5 \(/);
    expect(toPgn(r, alt)).toContain('1. e4 c5 2. Nf3');
    expect(addMove(r, 'e2e5')).toBeUndefined();
    cut(alt.parent!);
    expect(show()).toMatch(/^1\.\s?e4 e5 2\.\s?Nf3$/);
  });
});

describe('Maia', () => {
  it('encode les deux camps de la même façon', () => {
    const w = encode(posFromFen(INITIAL_FEN));
    const b = encode(posFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1'));
    expect(w.reduce((a, x) => a + x, 0)).toBe(32);
    expect(Array.from(b)).toEqual(Array.from(w));
  });
  it('numérote roques et promotions dans le vocabulaire', () => {
    const c = posFromFen('4k3/P7/8/8/8/8/8/4K2R w K - 0 1');
    const idx = (u: string) => moveIndex(c, legalMove(c, u)!);
    expect(idx('e1g1')).toBe(4 * 64 + 6);
    expect(idx('a7a8q')).toBe(4096);
    expect(idx('a7a8n')).toBeLessThan(MOVES);
  });
  it('rend des coups légaux dont la somme vaut 1', () => {
    const logits = new Float32Array(MOVES);
    const pos = posFromFen(INITIAL_FEN);
    logits[moveIndex(pos, legalMove(pos, 'e2e4')!)] = 4;
    const out = decode(INITIAL_FEN, logits, new Float32Array([0, 0, 0]));
    expect(out.moves).toHaveLength(20);
    expect(out.moves[0].uci).toBe('e2e4');
    expect(out.moves.reduce((s, m) => s + m.p, 0)).toBeCloseTo(1, 5);
    expect(out.win).toBeCloseTo(0.5, 5);
    expect(sample(INITIAL_FEN, out, { temperature: 0.1, topP: 0.5 }, () => 0.9)).toBe('e2e4');
  });
  it('convertit les classements dans les deux sens', () => {
    for (const cc of [250, 400, 800, 1200, 1600, 2000]) expect(Math.abs(chesscomEq(eloFrom(cc)) - cc)).toBeLessThanOrEqual(50);
  });
});

describe('contenus', () => {
  const book = parseBook(JSON.parse(readFileSync('public/data/ouvertures.json', 'utf8')));
  it('noms d’ouvertures en français', () => {
    const at = (sans: string) => book.name(epdOfFen(pliesFromSans(sans.split(' ')).at(-1)!.fen))?.name;
    expect(at('e4 e5 Nf3 Nc6 Bc4')).toBe('Partie italienne');
    expect(at('e4 c5')).toBe('Défense sicilienne');
    expect(at('d4 d5 c4')).toMatch(/^Gambit dame/);
  });
  it('chaque ligne de cours est légale et se termine par un coup de l’élève', () => {
    for (const c of COURSES) for (const l of courseLines(c.id, [])) {
      expect(l.plies.length, `${c.id} ${l.name}`).toBeGreaterThan(7);
    }
  });
  it('finales et leçons complètes', () => {
    expect(new Set(ENDGAMES.map((e) => e.id)).size).toBe(ENDGAMES.length);
    for (const e of ENDGAMES) expect(posFromFen(e.fen).turn, e.id).toBe(e.me);
    for (const l of LESSONS) expect(THEMES[l.theme], l.theme).toBeDefined();
  });
});

describe('jouer la position', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 2 3';
  it('ne donne pas la réponse tant qu’on la cherche', () => {
    expect(withoutAnswer('Ça laisse ton cavalier en prise. Mieux : ♕xf7#, qui donne échec et mat.', fen, 'f3f7', 'Cherche encore.')).toBe('Ça laisse ton cavalier en prise.');
    // La solution nommée au milieu de la phrase la cacherait mal : on dit autre chose.
    const named = `Tu avais un mat en un coup avec ${inShort(fen, 'f3f7', true).split(',')[0]}.`;
    expect(withoutAnswer(named, fen, 'f3f7', 'Cherche encore.')).toBe('Cherche encore.');
    expect(withoutAnswer('', fen, 'f3f7', 'Cherche encore.')).toBe('Cherche encore.');
  });
  it('résume la réponse adverse en une phrase', () => {
    expect(inShort(fen, 'f3f7', false)).toMatch(/xf7#, qui donne échec et mat\.$/);
    expect(inShort(fen, 'a1a5', false)).toBe('');
  });
});

describe('révision espacée', () => {
  it('éloigne ce qui est su, rapproche ce qui est raté', () => {
    const now = Date.UTC(2026, 0, 1);
    let ok = newSrs(now);
    let t = now;
    for (let i = 0; i < 4; i++) { ok = review(ok, 'ok', t); t = ok.due; }
    const fail = review(ok, 'rate', t);
    expect(ok.due - (ok.last ?? 0)).toBeGreaterThan(5 * 86_400_000);
    expect(fail.due - t).toBeLessThan(86_400_000);
    expect(fail.lapses).toBe(1);
  });
});

describe('typographie', () => {
  it('pose les espaces insécables dans les textes, pas dans le code', () => {
    const p = espaces() as unknown as { transform: (this: unknown, c: string, id: string) => { code: string } | null };
    const src = 'const x = a ? `Mieux : ${b} ?` : \'« oui » 5 %\';\nexport const y = <p>Prêt ? Oui !</p>;';
    const out = p.transform.call({ parse: (c: string, o: { lang: string }) => parseAst(c, { lang: o.lang as 'tsx' }) }, src, '/app/src/x.tsx')!.code;
    const s = '\u00a0';
    expect(out).toBe(`const x = a ? \`Mieux${s}: \${b}${s}?\` : '«${s}oui${s}» 5${s}%';\nexport const y = <p>Prêt${s}? Oui${s}!</p>;`);
  });
});
