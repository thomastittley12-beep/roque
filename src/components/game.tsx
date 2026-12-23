import { useEffect, useRef, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Color, Ply } from '../lib/chess/core';
import { showSan } from '../lib/chess/french';
import { CLASSES, type Cls } from '../lib/review/classes';
import { expected, showScore, type Score } from '../lib/review/score';
import { ClsIcon } from './clsIcon';
import { IconButton } from './ui';

export function EvalBar({ score, side = 'white' }: { score?: Score; side?: Color }) {
  const w = score === undefined ? 0.5 : expected(score, 'white');
  const lead = w >= 0.5 ? 'white' : 'black';
  return (
    <div className={`evalbar ${side}`} style={{ '--w': `${Math.max(3, Math.min(97, w * 100))}%` } as React.CSSProperties} role="img" aria-label={score === undefined ? 'Évaluation en cours' : `Évaluation ${showScore(score)}`}>
      <i />
      {score !== undefined && <b className={lead}>{showScore(score).replace(/^[+−-]/, '')}</b>}
    </div>
  );
}

export function EvalPill({ score }: { score: Score }) {
  const w = expected(score, 'white');
  return <span className={`pill ${w > 0.5 ? 'w' : w < 0.5 ? 'b' : ''}`}>{showScore(score)}</span>;
}

/** Courbe de la partie. Blanc en haut quand les blancs ont l'avantage. */
export function Graph({ scores, classes, idx, onSelect, side = 'white' }: { scores: Score[]; classes?: Cls[]; idx?: number; onSelect?: (i: number) => void; side?: Color }) {
  const ref = useRef<SVGSVGElement>(null);
  const W = 320;
  const H = 84;
  const n = Math.max(1, scores.length - 1);
  const x = (i: number) => (i / n) * W;
  const y = (s: Score) => { const e = expected(s, side); return H - 3 - e * (H - 6); };
  const line = scores.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s).toFixed(1)}`).join('');
  const pick = (e: PointerEvent) => {
    if (!onSelect || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    onSelect(Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n))) - 1);
  };
  return (
    <svg ref={ref} className={`graph ${side}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e); }} onPointerMove={(e) => { if (e.buttons) pick(e); }} role="img" aria-label="Courbe d'évaluation de la partie">
      <path className="mine" d={`${line}L${W} ${H}L0 ${H}Z`} />
      <path className="mid" d={`M0 ${H / 2}H${W}`} vectorEffect="non-scaling-stroke" />
      {idx !== undefined && <path className="cursor" d={`M${x(idx + 1)} 0V${H}`} vectorEffect="non-scaling-stroke" />}
      {classes?.map((c, i) => ['brillant', 'superbe', 'erreur', 'manque', 'gaffe'].includes(c) && (
        <path key={i} className="dot" d={`M${x(i + 1)} ${y(scores[i + 1])}h.01`} stroke={CLASSES[c].color} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

/** Liste des coups : bande qui défile sur téléphone, colonne sur grand écran. */
export function Moves({ plies, first = 'white', number = 1, idx, onSelect, classes }: { plies: Ply[]; first?: Color; number?: number; idx: number; onSelect: (i: number) => void; classes?: (Cls | undefined)[] }) {
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const b = box.current;
    const cur = b?.querySelector<HTMLElement>('[aria-current]');
    if (!b) return;
    if (!cur) { b.scrollTo({ left: 0, top: 0 }); return; }
    b.scrollTo({ left: cur.offsetLeft - b.clientWidth / 2 + cur.offsetWidth / 2, top: cur.offsetTop - b.clientHeight / 2, behavior: 'smooth' });
  }, [idx, plies.length]);
  const pad = first === 'black' ? 1 : 0;
  const rows: ReactNode[] = [];
  for (let r = 0; r * 2 < plies.length + pad; r++) {
    const cell = (i: number) => {
      const p = plies[i];
      if (!p) return <span key={i} className={i < 0 ? 'mv gap' : 'mv none'}>{i < 0 ? '…' : ''}</span>;
      const c = classes?.[i];
      const shown = c && !['excellent', 'bon', 'force', 'meilleur'].includes(c) ? c : undefined;
      return (
        <button key={i} type="button" className={`mv ${c ?? ''}`} aria-current={i === idx ? 'step' : undefined} onClick={() => onSelect(i)}>
          {shown && <ClsIcon cls={shown} size={16} />}{showSan(p.san)}
        </button>
      );
    };
    rows.push(<li key={r}><span className="no">{number + r}.</span>{cell(r * 2 - pad)}{cell(r * 2 + 1 - pad)}</li>);
  }
  return <ol className="moves" ref={box}>{rows}</ol>;
}

interface Steps { idx: number; max: number; onSelect: (i: number) => void; min?: number }
/** Flèches du clavier pour avancer et reculer. */
function useArrows({ idx, max, min = -1, onSelect }: Steps) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.altKey || e.ctrlKey || e.metaKey) return;
      const to = e.key === 'ArrowLeft' ? idx - 1 : e.key === 'ArrowRight' ? idx + 1 : e.key === 'Home' || e.key === 'ArrowUp' ? min : e.key === 'End' || e.key === 'ArrowDown' ? max : undefined;
      if (to === undefined) return;
      e.preventDefault();
      onSelect(Math.max(min, Math.min(max, to)));
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [idx, max, min, onSelect]);
}

/** Bouton d'une barre d'outils : icône et petit nom dessous. */
export function Tool({ icon, label, main, ...rest }: { icon: ReactNode; label: string; main?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`tool ${main ? 'main' : ''}`} {...rest}>{icon}<span>{label}</span></button>;
}
/** Pas à pas : des flèches seules, plus étroites que les autres outils. */
const Arrow = ({ icon, label, ...rest }: { icon: ReactNode; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className="tool arrow" aria-label={label} title={label} {...rest}>{icon}</button>;
export function StepTools(p: Steps) {
  useArrows(p);
  const { idx, max, min = -1, onSelect } = p;
  return (
    <>
      <Arrow icon={<ChevronLeft size={30} strokeWidth={2.4} />} label="Coup précédent" disabled={idx <= min} onClick={() => onSelect(idx - 1)} />
      <Arrow icon={<ChevronRight size={30} strokeWidth={2.4} />} label="Coup suivant" disabled={idx >= max} onClick={() => onSelect(idx + 1)} />
    </>
  );
}

export function Nav({ children, ...p }: Steps & { children?: ReactNode }) {
  useArrows(p);
  const { idx, max, min = -1, onSelect } = p;
  return (
    <div className="nav">
      <IconButton label="Début" disabled={idx <= min} onClick={() => onSelect(min)}><ChevronFirst size={24} /></IconButton>
      <IconButton label="Coup précédent" disabled={idx <= min} onClick={() => onSelect(idx - 1)}><ChevronLeft size={28} /></IconButton>
      <IconButton label="Coup suivant" disabled={idx >= max} onClick={() => onSelect(idx + 1)}><ChevronRight size={28} /></IconButton>
      <IconButton label="Fin" disabled={idx >= max} onClick={() => onSelect(max)}><ChevronLast size={24} /></IconButton>
      {children}
    </div>
  );
}

export function PlayerBar({ name, elo, clock, active, color, captured, face, children }: { name: string; elo?: number; clock?: string; active?: boolean; color: Color; captured?: ReactNode; face?: ReactNode; children?: ReactNode }) {
  return (
    <div className={`player ${active ? 'active' : ''}`}>
      {face}
      <i className={`stone ${color}`} aria-label={color === 'white' ? 'Blancs' : 'Noirs'} />
      <b>{name}</b>{elo ? <small>({elo})</small> : null}
      <span className="taken">{captured}</span>{children}
      {clock && <span className={`clock ${active ? 'on' : ''}`}>{clock}</span>}
    </div>
  );
}
