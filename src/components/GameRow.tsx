import { ago, dec, TIME } from '../lib/format';
import type { GameRow as G } from '../lib/db/types';
import { useQueue } from '../lib/review/queue';
import { go } from '../lib/router';
import { other } from '../lib/chess/core';

export const outcome = (g: G): 'gagne' | 'perdu' | 'nulle' | undefined =>
  !g.me || g.result === '*' ? undefined : g.result === '1/2-1/2' ? 'nulle' : (g.result === '1-0') === (g.me === 'white') ? 'gagne' : 'perdu';
const MARK = { gagne: { s: '+', t: 'Victoire' }, perdu: { s: '−', t: 'Défaite' }, nulle: { s: '=', t: 'Nulle' } };

export function GameLine({ game: g }: { game: G }) {
  const q = useQueue();
  const o = outcome(g);
  const foe = g.me ? other(g.me) : undefined;
  const name = foe ? (foe === 'white' ? g.white : g.black) : `${g.white} – ${g.black}`;
  const elo = foe && (foe === 'white' ? g.whiteElo : g.blackElo);
  const kind = g.source === 'coach' ? 'Avec le coach' : g.source === 'bot' ? 'Contre un adversaire' : g.source === 'ami' ? 'Contre un ami' : g.timeClass ? TIME[g.timeClass] : 'PGN';
  const acc = g.summary && g.me ? g.summary.accuracy[g.me] : undefined;
  return (
    <button type="button" className="row game" onClick={() => go(`/partie/${g.id}`)}>
      <span className={`res ${o ?? ''}`} aria-label={o && MARK[o].t}>{o ? MARK[o].s : '•'}</span>
      <span className="row-main"><b>{name}{elo ? <small> ({elo})</small> : null}</b><small>{[kind, ago(g.playedAt), g.end].filter(Boolean).join(', ')}</small></span>
      <span className="row-end">
        {acc !== undefined ? <b className="acc">{dec(acc)}</b>
          : q.current === g.id ? <span className="chip num">{Math.round(q.p * 100)} %</span>
          : q.ids.includes(g.id) ? <span className="chip">En attente</span>
          : <span className="chip go">Analyser</span>}
      </span>
    </button>
  );
}
