import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, legalMove, parseGame, pliesFromSans, posFromFen, after, uciOf, gameEnd, epdOf } from '../src/lib/chess/core';
import { captureGain, discoveries, exchange, forkTargets, hangingPieces, lines, mateInOne, matePattern, trappedPiece } from '../src/lib/chess/tactics';
import { explainMove, ideas, pvOutcome } from '../src/lib/chess/explain';
import { isSacrifice, classify } from '../src/lib/review/classify';
import { gameAccuracy, moveAccuracy } from '../src/lib/review/accuracy';
import { mateScore, showScore, winProb } from '../src/lib/review/score';
import { showSan, speakSan } from '../src/lib/chess/french';

const sq = (n: string) => (n.charCodeAt(1) - 49) * 8 + n.charCodeAt(0) - 97;
const mv = (fen: string, uci: string) => { const p = posFromFen(fen); const m = legalMove(p, uci)!; return { p, m, n: after(p, m) }; };

describe('échanges', () => {
  it('compte les recaptures', () => {
    // Tour qui prend un pion défendu par un pion : −4
    const { p, m } = mv('4k3/8/3p4/4p3/8/8/8/4R1K1 w - - 0 1', 'e1e5');
    expect(exchange(p, m)).toBe(-4);
    expect(captureGain(p, sq('e5'))).toBe(0);
  });
  it('respecte les clouages', () => {
    // Le cavalier d5 est défendu par le pion e6, cloué sur le roi par la tour e1.
    const p = posFromFen('4k3/8/4p3/3n4/8/1B6/8/4R1K1 w - - 0 1');
    expect(hangingPieces(p, 'black').map((h) => h.sq)).toContain(sq('d5'));
  });
  it('voit une pièce en prise', () => {
    const h = hangingPieces(posFromFen('rnbqkb1r/pppp1ppp/8/4p3/4n3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 1'), 'black');
    expect(h[0]).toMatchObject({ sq: sq('e4'), role: 'knight', gain: 3 });
  });
});

describe('motifs', () => {
  it('fourchette royale en c7', () => {
    const { n, p, m } = mv('r1bqkbnr/pp1ppppp/2p5/1N6/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1', 'b5c7');
    // La dame d8 peut prendre : pas une vraie fourchette.
    expect(forkTargets(n, m.to)).toEqual([]);
    expect(p.turn).toBe('white');
    const ok = mv('r3k3/pp1p4/8/1N6/8/8/8/4K3 w q - 0 1', 'b5c7');
    expect(forkTargets(ok.n, ok.m.to).map((t) => t.role)).toEqual(['king', 'rook']);
  });
  it('clouage et enfilade', () => {
    const pin = lines(posFromFen('4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1'), 'white');
    expect(pin[0]).toMatchObject({ kind: 'clouage', front: { role: 'knight' }, back: { role: 'king' } });
    const skewer = lines(posFromFen('4q3/8/8/4k3/8/8/8/K3R3 b - - 0 1'), 'white');
    expect(skewer[0]).toMatchObject({ kind: 'enfilade', front: { role: 'king' }, back: { role: 'queen' } });
  });
  it('attaque à la découverte', () => {
    const { p, m, n } = mv('3qk3/8/8/8/3N4/8/8/3RK3 w - - 0 1', 'd4f5');
    expect(discoveries(p, m, n)[0]).toMatchObject({ slider: sq('d1'), target: { role: 'queen' } });
  });
  it('mats en un, du couloir et à l’étouffée', () => {
    const p = posFromFen('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1');
    const m = mateInOne(p)!;
    expect(uciOf(p, m)).toBe('a1a8');
    expect(matePattern(after(p, m))).toBe('couloir');
    const s = mv('6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', 'g5f7');
    expect(matePattern(s.n)).toBe('etouffe');
  });
  it('pièce piégée', () => {
    // Le fou a7 est enfermé : b6 est défendu par c7.
    const p = posFromFen('1r4k1/B1p2ppp/1p6/8/8/8/5PPP/6K1 b - - 0 1');
    const n = after(p, legalMove(p, 'b8a8')!);
    expect(trappedPiece(n)?.sq).toBe(sq('a7'));
  });
});

describe('explications', () => {
  it('roque et développement', () => {
    const plies = pliesFromSans(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']);
    const p = posFromFen(plies[5].fen);
    expect(ideas(p, legalMove(p, 'e1g1')!)[0].key).toBe('roque');
    const q = posFromFen(plies[1].fen);
    expect(ideas(q, legalMove(q, 'g1f3')!).map((i) => i.key)).toContain('developpe');
  });
  it('annonce une promotion plutôt qu’une dame perdue', () => {
    const out = pvOutcome(posFromFen('8/P7/8/8/8/1k6/8/K7 w - - 0 1'), ['a7a8q', 'b3c3']);
    expect(out.promoted).toBe('white');
    expect(out.net).toBe(8);
  });
  it('explique une pièce laissée en prise', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const e = explainMove({ fen, uci: 'f3g5', cls: 'gaffe', mine: true, bestPv: ['f1b5', 'a7a6'], replyPv: ['d8g5', 'd2d4'], before: 30, after: -350 });
    expect(e.tags).toEqual(['piece-en-prise']);
    expect(e.text).toContain('prendre gratuitement');
    expect(e.text).toContain('Mieux :');
  });
  it('ne prend pas un échec pour une défense', () => {
    const p = posFromFen('4k3/8/8/3p4/2n1Q3/8/8/4K3 b - - 0 1');
    const list = ideas(p, legalMove(p, 'd5e4')!);
    expect(list.map((i) => i.key)).not.toContain('defend');
  });
});

describe('étiquettes', () => {
  const ev = (score: number, pv: string[], s2?: number) => ({ depth: 14, lines: [{ score, pv }, ...(s2 === undefined ? [] : [{ score: s2, pv: ['a2a3'] }])] });
  const base = { fen: INITIAL_FEN, color: 'white' as const, prevLoss: 0, inBook: false, legalCount: 20, rating: 1800 };
  it('suit les seuils de points espérés', () => {
    const at = (after: number) => classify({ ...base, uci: 'a2a4', before: ev(0, ['e2e4'], 0), after: ev(after, ['e7e5']) }).cls;
    // 0,5 − winProb(cp)
    expect(at(-10)).toBe('excellent');
    expect(at(-40)).toBe('bon');
    expect(at(-80)).toBe('imprecision');
    expect(at(-160)).toBe('erreur');
    expect(at(-300)).toBe('gaffe');
    expect(classify({ ...base, uci: 'e2e4', before: ev(0, ['e2e4'], 0), after: ev(-30, ['e7e5']) }).cls).toBe('meilleur');
  });
  it('reconnaît une occasion ratée', () => {
    const r = classify({ ...base, uci: 'a2a4', prevLoss: 0.25, before: ev(400, ['e2e4'], 0), after: ev(20, ['e7e5']) });
    expect(r.cls).toBe('manque');
  });
  it('reconnaît un sacrifice', () => {
    // Fxh7+ classique : le fou est offert.
    const fen = 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1';
    expect(isSacrifice(posFromFen(fen), 'd3h7')).toBe(true);
    expect(isSacrifice(posFromFen(fen), 'e1g1')).toBe(false);
    expect(isSacrifice(posFromFen(INITIAL_FEN), 'e2e4')).toBe(false);
  });
});

describe('chiffres', () => {
  it('formule de Lichess', () => {
    expect(winProb(0)).toBeCloseTo(0.5);
    expect(winProb(100)).toBeCloseTo(0.591, 2);
    expect(moveAccuracy(60, 50)).toBeCloseTo(64.6, 0);
    const acc = gameAccuracy([15, 20, 10, 25, 20, 30]);
    expect(acc.white).toBeGreaterThan(90);
    expect(acc.black).toBeGreaterThan(90);
  });
  it('mats', () => {
    expect(showScore(mateScore(3))).toBe('M3');
    expect(showScore(mateScore(-2))).toBe('-M2');
    expect(winProb(mateScore(-2))).toBe(0);
  });
});

describe('notation et PGN', () => {
  it('écrit et dit les coups', () => {
    expect(showSan('Nxe5', 'francais')).toBe('Cxe5');
    expect(showSan('e8=Q+', 'francais')).toBe('e8=D+');
    expect(speakSan('Nxe5+')).toBe('cavalier prend e5, échec');
    expect(speakSan('O-O')).toBe('petit roque');
  });
  it('lit un PGN de chess.com avec pendule', () => {
    const g = parseGame('[Event "Live Chess"]\n[White "a"]\n[Black "b"]\n[Result "1-0"]\n\n1. e4 {[%clk 0:09:58.3]} 1... e5 {[%clk 0:09:55]} 2. Bc4 {[%clk 0:09:50]} 2... Nc6 3. Qh5 Nf6 4. Qxf7# 1-0');
    expect(g.plies).toHaveLength(7);
    expect(g.plies[0].clock).toBeCloseTo(598.3);
    expect(g.plies[6].san).toBe('Qxf7#');
  });
  it('détecte la répétition', () => {
    const plies = pliesFromSans(['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);
    const epds = [epdOf(posFromFen(INITIAL_FEN)), ...plies.map((p) => epdOf(posFromFen(p.fen)))];
    expect(gameEnd(posFromFen(plies[7].fen), epds)?.reason).toBe('repetition');
  });
});
