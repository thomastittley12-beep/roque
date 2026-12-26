import { useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, ArrowUpDown, Users } from 'lucide-react';
import { chessgroundDests } from 'chessops/compat';
import { Board, type Arrow } from '../components/Board';
import { EvalPill, Moves, Nav } from '../components/game';
import { Button, Header, IconButton, Sheet } from '../components/ui';
import { INITIAL_FEN, epdOfFen, other, playUci, posFromFen, type Color, type Ply } from '../lib/chess/core';
import { showSan } from '../lib/chess/french';
import { chesscomEq } from '../lib/coach/bots';
import { loadMaia, maiaMoves } from '../lib/engine/maia';
import { useEngine, useMaia, useRows } from '../lib/hooks';
import { lineId, pliesFromUcis, saveLine } from '../lib/lines';
import { useMyBook } from '../lib/myOpenings';
import { loadBook, type Book } from '../lib/openings';
import { listOf } from '../lib/router';
import { moveSound, play } from '../lib/sound';
import { toast, useApp } from '../lib/state';
import { MINE } from './Train';

export function Openings({ query }: { query: URLSearchParams }) {
  const level = useApp((s) => s.profile.settings.coachLevel);
  const games = useRows('games');
  const [plies, setPlies] = useState<Ply[]>(() => pliesFromUcis(listOf(query, 'coups')));
  const [idx, setIdx] = useState(plies.length - 1);
  const [side, setSide] = useState<Color>(query.get('cote') === 'black' ? 'black' : 'white');
  const [book, setBook] = useState<Book>();
  const [human, setHuman] = useState<{ fen: string; p: Map<string, number> }>();
  const [save, setSave] = useState(false);
  const mine = useMyBook(games?.length);
  const maia = useMaia();
  const fen = idx < 0 ? INITIAL_FEN : plies[idx].fen;
  const ev = useEngine(fen, { nodes: 400_000, multipv: 3 });
  useEffect(() => { void loadBook().then(setBook, () => undefined); }, []);
  useEffect(() => {
    if (maia.status !== 'pret') return;
    let live = true;
    maiaMoves(fen, level, level).then((r) => { if (live) setHuman({ fen, p: new Map(r.moves.map((m) => [m.uci, m.p])) }); }, () => undefined);
    return () => { live = false; };
  }, [fen, maia.status, level]);

  const name = useMemo(() => {
    if (!book) return undefined;
    for (let i = idx; i >= 0; i--) { const n = book.name(epdOfFen(plies[i].fen)); if (n) return n; }
    return undefined;
  }, [book, plies, idx]);

  const rows = useMemo(() => {
    const pos = posFromFen(fen);
    const own = mine?.get(`${side}|${epdOfFen(fen)}`);
    const p = human?.fen === fen ? human.p : undefined;
    const top = new Map((ev?.lines ?? []).map((l) => [l.pv[0], l.score]));
    const out = [];
    for (const [from, tos] of chessgroundDests(pos)) {
      for (const to of tos) {
        const r = playUci(pos, from + to) ?? playUci(pos, `${from}${to}q`);
        // Le roque apparaît aussi comme « roi sur tour » : on ne garde que l'écriture habituelle.
        if (!r || r.ply.uci.slice(0, 4) !== from + to) continue;
        const epd = epdOfFen(r.ply.fen);
        const lines = book?.lines(epd) ?? 0;
        const stat = own?.get(r.ply.uci);
        const q = p?.get(r.ply.uci) ?? 0;
        if (!lines && !stat && q < 0.06 && !(top.has(r.ply.uci) && !p)) continue;
        out.push({ ...r.ply, lines, stat, q, name: lines ? book?.name(epd)?.name : undefined, score: top.get(r.ply.uci) });
      }
    }
    return out.sort((a, b) => (p ? b.q - a.q : b.lines - a.lines) || (b.stat?.n ?? 0) - (a.stat?.n ?? 0)).slice(0, 12);
  }, [fen, book, mine, human, ev, side]);

  const push = (uci: string) => {
    const r = playUci(posFromFen(fen), uci);
    if (!r) return;
    play(moveSound(r.ply.san));
    if (plies[idx + 1]?.uci !== r.ply.uci) setPlies([...plies.slice(0, idx + 1), r.ply]);
    setIdx(idx + 1);
  };
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.scrollTo(0, 0); }, [fen, human]);
  const best = ev?.lines[0]?.pv[0];
  const arrows: Arrow[] = best ? [{ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'idee' }] : [];
  const inBook = idx < 0 || !!book?.has(epdOfFen(fen));
  return (
    <div className="page">
      <Header title="Explorateur" parent="/ouvertures" actions={<>
        <IconButton label="Ajouter la ligne à mes révisions" disabled={idx < 2} onClick={() => setSave(true)}><BookmarkPlus size={21} /></IconButton>
        <IconButton label="Tourner l'échiquier" onClick={() => setSide(other(side))}><ArrowUpDown size={21} /></IconButton>
      </>} />
      <div className="stage explorer">
        <div className="stage-main">
          <div className="op-name"><b>{name?.name ?? (idx < 0 ? 'Position de départ' : 'Ouverture libre')}</b>{ev && <EvalPill score={ev.lines[0].score} />}<small>{inBook ? name?.eco : 'Hors théorie'}</small></div>
          <Board fen={fen} last={plies[idx]?.uci} side={side} play="both" onMove={push} arrows={arrows} />
        </div>
        <div className="stage-side">
          {plies.length > 0 && <Moves plies={plies} idx={idx} onSelect={setIdx} />}
          <div className="scroll list op" ref={list}>
            {rows.map((r) => (
              <button key={r.uci} type="button" className="row" onClick={() => push(r.uci)}>
                <b className="op-san">{showSan(r.san)}</b>
                <span className="row-main"><small>{r.name ?? (r.lines ? 'Théorie' : r.stat ? 'Dans tes parties' : 'Hors théorie')}</small>
                  {r.stat && <span className="wdl" role="img" aria-label={`${r.stat.win} gagnées, ${r.stat.draw} nulles, ${r.stat.loss} perdues`}>{r.stat.win > 0 && <i className="w" style={{ flex: r.stat.win }}>{r.stat.win}</i>}{r.stat.draw > 0 && <i className="d" style={{ flex: r.stat.draw }}>{r.stat.draw}</i>}{r.stat.loss > 0 && <i className="l" style={{ flex: r.stat.loss }}>{r.stat.loss}</i>}</span>}
                </span>
                <span className="row-end">{r.q >= 0.005 ? `${Math.round(r.q * 100)} %` : r.score !== undefined ? <EvalPill score={r.score} /> : ''}</span>
              </button>
            ))}
            {!rows.length && <p className="center">Aucun coup connu ici.</p>}
            {maia.status !== 'pret'
              ? <button type="button" className="row more" disabled={maia.status === 'chargement'} onClick={() => void loadMaia().catch(() => toast('Le téléchargement a échoué', 'erreur'))}><Users size={19} /><span className="row-main"><small>{maia.status === 'chargement' ? `Téléchargement, ${Math.round(maia.progress * 100)} %` : 'Voir ce que jouent les autres (46 Mo)'}</small></span></button>
              : <p><small>En % : ce que jouent les joueurs autour de {chesscomEq(level)} sur chess.com.</small></p>}
          </div>
          <div className="bottom">
            <Nav idx={idx} max={plies.length - 1} onSelect={setIdx} />
          </div>
        </div>
      </div>
      {save && <SaveSheet plies={plies.slice(0, Math.min(idx + 1, 80))} name={name?.name ?? 'Ma ligne'} side={side} onClose={() => setSave(false)} />}
    </div>
  );
}

function SaveSheet({ plies, name: init, side, onClose }: { plies: Ply[]; name: string; side: Color; onClose: () => void }) {
  const [name, setName] = useState(init);
  const save = async () => {
    await saveLine({ id: lineId(MINE, `${name} ${plies.map((p) => p.uci).join('')}`), course: MINE, name: name.trim() || init, me: side, plies });
    toast('Ligne ajoutée à tes révisions', 'ok');
    onClose();
  };
  return (
    <Sheet title="Ajouter à mes lignes" onClose={onClose}>
      <p>{plies.map((p, i) => `${i % 2 ? '' : `${i / 2 + 1}. `}${showSan(p.san)}`).join(' ')}</p>
      <label>Nom<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
      <p><small>Tu joues les {side === 'white' ? 'blancs' : 'noirs'}. Tourne l’échiquier pour changer.</small></p>
      <Button kind="go" big wide onClick={() => void save()}>Ajouter</Button>
    </Sheet>
  );
}
