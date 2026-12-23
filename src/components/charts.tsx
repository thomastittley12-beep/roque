import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

export interface Point { x: number; y: number; label: string }

/** Graduations rondes qui encadrent les valeurs. */
function ticks(lo: number, hi: number, n = 3): number[] {
  const raw = (hi - lo || 1) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

/** Une seule série, avec un curseur qui suit le doigt. `dots` montre aussi les valeurs brutes. */
export function LineChart({ points, dots, title, fmt = (v) => String(Math.round(v)), onPick }: {
  points: Point[]; dots?: number[]; title: string; fmt?: (v: number) => string; onPick?: (i: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const [at, setAt] = useState<number>();
  if (points.length < 2) return null;
  const all = [...points.map((p) => p.y), ...(dots ?? [])];
  const t = ticks(Math.min(...all), Math.max(...all));
  const [lo, hi] = [t[0], t[t.length - 1]];
  const n = points.length - 1;
  const px = (i: number) => (i / n) * 100;
  const py = (v: number) => 100 - ((v - lo) / (hi - lo)) * 100;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${px(i).toFixed(2)} ${py(p.y).toFixed(2)}`).join('');
  const move = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setAt(Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n))));
  };
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(n, (at ?? n) + d))); }
    if (e.key === 'Enter' && at !== undefined) onPick?.(at);
  };
  const cur = at ?? n;
  return (
    <figure className="chart">
      <figcaption id={id} className="vh">{title}</figcaption>
      <div className="chart-in">
        <div className="chart-y" aria-hidden="true">{t.map((v) => <span key={v} style={{ top: `${py(v)}%` }}>{fmt(v)}</span>)}</div>
        <div
          ref={box} className="plot" tabIndex={0} role="slider" aria-labelledby={id} aria-valuemin={0} aria-valuemax={n} aria-valuenow={cur} aria-valuetext={`${points[cur].label} : ${fmt(dots?.[cur] ?? points[cur].y)}`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onPointerLeave={() => setAt(undefined)} onKeyDown={key} onBlur={() => setAt(undefined)}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {t.map((v) => <path key={v} className="grid" d={`M0 ${py(v)}H100`} vectorEffect="non-scaling-stroke" />)}
            <path className="wash" d={`${path}L100 100L0 100Z`} />
            <path className="line" d={path} vectorEffect="non-scaling-stroke" />
          </svg>
          {dots?.map((v, i) => <i key={i} className="raw" style={{ left: `${px(i)}%`, top: `${py(v)}%` }} />)}
          {at !== undefined && <i className="hair" style={{ left: `${px(at)}%` }} />}
          <i className="end" style={{ left: `${px(cur)}%`, top: `${py(points[cur].y)}%` }} />
          {at !== undefined && (
            <div className="tip" style={{ left: `${Math.max(14, Math.min(86, px(at)))}%` }}>
              <b>{fmt(dots?.[at] ?? points[at].y)}</b><small>{points[at].label}</small>{dots && <small>Tendance {fmt(points[at].y)}</small>}
            </div>
          )}
        </div>
      </div>
    </figure>
  );
}

export interface Bar { key: string; label: ReactNode; value: number; text: string; note?: string; onClick?: () => void }
/** Barres horizontales : une grandeur, une couleur, la valeur au bout. */
export function Bars({ rows, max }: { rows: Bar[]; max?: number }) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 1e-9);
  return (
    <ul className="bars">
      {rows.map((r) => {
        const inner = <><span className="bar-label">{r.label}</span><span className="bar-track"><i style={{ width: `${Math.max(1.5, (r.value / top) * 100)}%` }} /><b className="num">{r.text}</b></span></>;
        return <li key={r.key} title={r.note}>{r.onClick ? <button type="button" onClick={r.onClick}>{inner}</button> : <div>{inner}</div>}</li>;
      })}
    </ul>
  );
}
