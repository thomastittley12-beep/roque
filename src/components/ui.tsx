import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { back, go } from '../lib/router';
import { useApp } from '../lib/state';
import { Mascot, type Mood } from './Mascot';

type Kind = 'go' | 'plain' | 'soft' | 'danger' | 'ghost';
export function Button({ kind = 'plain', big, wide, icon, children, className = '', ...rest }: {
  kind?: Kind; big?: boolean; wide?: boolean; icon?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`btn ${kind} ${big ? 'big' : ''} ${wide ? 'wide' : ''} ${className}`} {...rest}>
      {icon}{children && <span>{children}</span>}
    </button>
  );
}

export function IconButton({ label, children, on, ...rest }: { label: string; on?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`icon-btn ${on ? 'on' : ''}`} aria-label={label} title={label} aria-pressed={on} {...rest}>{children}</button>;
}

/** Page ordinaire : titre, retour, contenu défilant. */
export function Page({ title, parent, actions, children, className = '' }: { title: string; parent?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`page ${className}`}>
      <Header title={title} parent={parent} actions={actions} />
      <main className="content">{children}</main>
    </div>
  );
}
export function Header({ title, parent, actions, onBack }: { title: ReactNode; parent?: string; actions?: ReactNode; onBack?: () => void }) {
  return (
    <header className="top">
      {parent !== undefined || onBack ? <IconButton label="Retour" onClick={onBack ?? (() => back(parent))}><ChevronLeft size={26} /></IconButton> : <span className="top-pad" />}
      <h1>{title}</h1>
      <div className="top-actions">{actions}</div>
    </header>
  );
}

export function Card({ children, onClick, className = '' }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return onClick
    ? <button type="button" className={`card tap ${className}`} onClick={onClick}>{children}</button>
    : <section className={`card ${className}`}>{children}</section>;
}

export function Row({ icon, title, sub, end, to, onClick }: { icon?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; to?: string; onClick?: () => void }) {
  return (
    <button type="button" className="row" onClick={onClick ?? (() => to && go(to))}>
      {icon && <span className="row-icon">{icon}</span>}
      <span className="row-main"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {end && <span className="row-end">{end}</span>}
    </button>
  );
}

export function Coach({ mood, children, badge, compact }: { mood?: Mood; children: ReactNode; badge?: ReactNode; compact?: boolean }) {
  return (
    <div className={`coach ${compact ? 'compact' : ''}`}>
      <Mascot mood={mood} size={compact ? 46 : 60} />
      <div className="bubble" aria-live="polite">{badge && <div className="bubble-head">{badge}</div>}<div className="bubble-text">{children}</div></div>
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Toggle({ label, sub, on, onChange }: { label: string; sub?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className="toggle" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span className="row-main"><b>{label}</b>{sub && <small>{sub}</small>}</span>
      <span className="knob" aria-hidden="true" />
    </button>
  );
}

export function Sheet({ title, children, onClose }: { title?: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Le focus va à la feuille elle-même : aucun bouton ne s'allume sans raison.
  useEffect(() => { ref.current?.setAttribute('autofocus', ''); ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-label={title}>
      <div className="sheet-in">
        {title && <div className="sheet-head"><h2>{title}</h2><IconButton label="Fermer" onClick={onClose}><X size={22} /></IconButton></div>}
        {children}
      </div>
    </dialog>
  );
}

export function Progress({ value, label }: { value: number; label?: string }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <i style={{ width: `${value * 100}%` }} />
    </div>
  );
}

export function Empty({ mood = 'pensif', title, children, action }: { mood?: Mood; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><Mascot mood={mood} size={84} /><h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;
}

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span>{t.text}</span>
          {t.action && <button type="button" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
