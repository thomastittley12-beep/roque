import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ArrowUpDown, FolderInput, GraduationCap, Settings2, Trash2 } from 'lucide-react';
import { Board, type Arrow } from '../components/Board';
import { ClsIcon } from '../components/clsIcon';
import { EvalBar, EvalPill, Nav } from '../components/game';
import { Button, Coach, Header, IconButton, Segmented, Sheet } from '../components/ui';
import { INITIAL_FEN, epdOfFen, isValidFen, moveNumber, other, parseGame, plyColor, posFromFen, sanLine, type Color } from '../lib/chess/core';
import { explainMove } from '../lib/chess/explain';
import { showSan } from '../lib/chess/french';
import { addLine, addMove, cut, endOf, pathOf, promote, rootOf, toPgn, tokens, type Node } from '../lib/chess/tree';
import { newGame, saveGame } from '../lib/coach/live';
import { useEngine } from '../lib/hooks';
import { loadBook, type Book } from '../lib/openings';
import { CLASSES } from '../lib/review/classes';
import { classify, type PosEval } from '../lib/review/classify';
import { go } from '../lib/router';
import { moveSound, play } from '../lib/sound';
import { toast, useApp } from '../lib/state';

export function Analysis({ query }: { query: URLSearchParams }) {
  const asked = query.get('fen');
  const start = asked && isValidFen(asked) ? asked : INITIAL_FEN;
  const [root, setRoot] = useState<Node>(() => rootOf(start));
  const [cur, setCur] = useState<Node>(() => { addLine(root, (query.get('coups') ?? '').split(',').filter(Boolean)); return root; });
  const [side, setSide] = useState<Color>(query.get('cote') === 'black' ? 'black' : 'white');
  const [sheet, setSheet] = useState(false);
  const [book, setBook] = useState<Book>();
  const level = useApp((s) => s.profile.settings.coachLevel);
  const seen = useRef(new Map<string, PosEval>());
  const live = useEngine(cur.fen, { nodes: 3_000_000, multipv: 3 });
  if (live && live.depth >= 10) seen.current.set(cur.fen, live);
  useEffect(() => { void loadBook().then(setBook, () => undefined); }, []);

  const to = (n: Node) => { if (n.ply && n.parent === cur) play(moveSound(n.ply.san)); setCur(n); };
  const onMove = (uci: string) => { const n = addMove(cur, uci); if (n) { play(moveSound(n.ply!.san)); setCur(n); } };
  const line = pathOf(endOf(cur));
  const pos = useMemo(() => posFromFen(cur.fen), [cur]);

  const verdict = (() => {
    const p = cur.parent;
    const before = p && seen.current.get(p.fen);
    if (!p || !cur.ply || !before || !live || live.depth < 10) return undefined;
    const color = plyColor(root.fen, cur.depth - 1);
    const inBook = root.fen === INITIAL_FEN && cur.depth <= 20 && !!book?.has(epdOfFen(cur.fen));
    const { cls } = classify({ fen: p.fen, uci: cur.ply.uci, color, before, after: live, prevLoss: 0, prevTo: p.ply?.uci.slice(2, 4), inBook, legalCount: 9 });
    const text = explainMove({
      fen: p.fen, uci: cur.ply.uci, cls, mine: color === side, bestPv: before.lines[0].pv, replyPv: live.lines[0].pv, before: before.lines[0].score, after: live.lines[0].score,
      second: before.lines[1]?.score, opening: inBook ? book?.name(epdOfFen(cur.fen))?.name : undefined, recapture: p.ply?.uci.slice(2, 4) === cur.ply.uci.slice(2, 4) && p.ply.san.includes('x'),
    }).text;
    return { cls, text };
  })();

  const best = live?.lines.filter((l) => l.pv[0]) ?? [];
  const arrows: Arrow[] = best.slice(0, 2).map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), brush: i ? 'idee' : 'bon', width: i ? 7 : 11 }));
  const score = live?.lines[0]?.score;
  const toks = tokens(root);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [cur]);
  const playHere = async () => {
    await saveGame(newGame({ kind: 'coach', elo: level, me: side, startFen: cur.fen }));
    go('/jouer/partie');
  };
  return (
    <div className="page">
      <Header title="Analyse" parent="/entrainer" actions={<>
        <IconButton label="Tourner l'échiquier" onClick={() => setSide(other(side))}><ArrowUpDown size={21} /></IconButton>
        <IconButton label="Position et options" onClick={() => setSheet(true)}><Settings2 size={22} /></IconButton>
      </>} />
      <div className="stage analysis">
        <div className="stage-main">
          <Coach compact mood={verdict ? (CLASSES[verdict.cls].bad ? 'pensif' : 'content') : 'pensif'} badge={cur.ply ? <>{verdict && <ClsIcon cls={verdict.cls} />}<span>{showSan(cur.ply.san)}{verdict && ` : ${CLASSES[verdict.cls].label.toLowerCase()}`}</span></> : 'Analyse libre'}>
            {pos.isCheckmate() ? 'Échec et mat.' : pos.isStalemate() ? 'Pat : la partie est nulle.' : verdict?.text ?? (cur.ply ? 'Je réfléchis…' : 'Bouge les pièces des deux camps. Je commente chaque coup.')}
          </Coach>
          <EvalBar score={score} side={side} />
          <Board fen={cur.fen} last={cur.ply?.uci} side={side} play="both" onMove={onMove} arrows={arrows} mark={verdict && cur.ply ? { square: cur.ply.uci.slice(2, 4), cls: verdict.cls } : undefined} />
        </div>
        <div className="stage-side">
          <div className="pvs">
            {[0, 1, 2].map((i) => {
              const l = best[i];
              return (
                <button key={i} type="button" className="pv" disabled={!l} onClick={() => l && onMove(l.pv[0])}>
                  {l ? <><EvalPill score={l.score} /><span>{sanLine(cur.fen, l.pv, 9).map((s, k) => `${k === 0 || plyColor(cur.fen, k) === 'white' ? `${moveNumber(cur.fen, k)} ` : ''}${showSan(s)}`).join(' ')}</span></> : <span>&nbsp;</span>}
                </button>
              );
            })}
          </div>
          <div className="tree" ref={box}>
            {!toks.length && <small>Tes coups s’affichent ici. Reviens en arrière et joue autre chose pour créer une variante.</small>}
            {toks.map((k, i) => (k.t === 'open' ? <span key={i} className="par">(</span> : k.t === 'close' ? <span key={i} className="par">)</span>
              : <button key={k.node.id} type="button" className="mv" aria-current={k.node === cur ? 'step' : undefined} onClick={() => setCur(k.node)}>{k.no && <span className="no">{k.no}</span>}{showSan(k.node.ply!.san)}</button>))}
          </div>
          <div className="bottom">
            {live && <p className="center"><small className="num">Stockfish, profondeur {live.depth}</small></p>}
            <Nav idx={cur.depth - 1} max={line.length - 1} onSelect={(i) => to(i < 0 ? root : line[i])}>
              <IconButton label="Effacer à partir d’ici" disabled={!cur.ply} onClick={() => setCur(cut(cur))}><Trash2 size={20} /></IconButton>
            </Nav>
          </div>
        </div>
      </div>
      {sheet && (
        <Options
          fen={cur.fen} pgn={() => toPgn(root, cur)} side={side} onSide={setSide} onClose={() => setSheet(false)} onPlay={() => void playHere()} canPlay={!pos.isEnd()}
          onPromote={cur.parent && cur.parent.kids[0] !== cur ? () => { promote(cur); setSheet(false); } : undefined}
          onLoad={(r) => { seen.current.clear(); setRoot(r); setCur(r); setSheet(false); }}
        />
      )}
    </div>
  );
}

function Options({ fen, pgn, side, onSide, onClose, onPlay, canPlay, onPromote, onLoad }: {
  fen: string; pgn: () => string; side: Color; onSide: (c: Color) => void; onClose: () => void; onPlay: () => void; canPlay: boolean; onPromote?: () => void; onLoad: (root: Node) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const copy = async (what: string, value: string) => {
    try { await navigator.clipboard.writeText(value); toast(`${what} copié`, 'ok'); } catch { setText(value); }
  };
  const load = () => {
    const t = text.trim();
    if (isValidFen(t)) { onLoad(rootOf(t)); return; }
    try {
      const g = parseGame(t);
      if (!g.plies.length) throw new Error();
      const r = rootOf(g.startFen);
      addLine(r, g.plies.map((p) => p.uci));
      onLoad(r);
    } catch { setError('Ce n’est ni un FEN ni un PGN valide.'); }
  };
  return (
    <Sheet title="Position" onClose={onClose}>
      <Segmented label="Ton côté" value={side} onChange={onSide} options={[{ value: 'white', label: 'Je suis blanc' }, { value: 'black', label: 'Je suis noir' }]} />
      <Button kind="go" wide icon={<GraduationCap size={20} />} disabled={!canPlay} onClick={onPlay}>Jouer cette position contre le coach</Button>
      {onPromote && <Button wide onClick={onPromote}>En faire la suite principale</Button>}
      <div className="btns"><Button icon={<Copy size={18} />} onClick={() => void copy('FEN', fen)}>Copier le FEN</Button><Button icon={<Copy size={18} />} onClick={() => void copy('PGN', pgn())}>Copier le PGN</Button></div>
      <label>Charger un FEN ou un PGN<textarea rows={4} value={text} onChange={(e) => { setText(e.target.value); setError(undefined); }} spellCheck={false} /></label>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="btns"><Button onClick={() => onLoad(rootOf(INITIAL_FEN))}>Position de départ</Button><Button icon={<FolderInput size={18} />} disabled={!text.trim()} onClick={load}>Charger</Button></div>
    </Sheet>
  );
}
