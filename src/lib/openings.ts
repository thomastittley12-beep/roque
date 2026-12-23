import { hashEpd } from './chess/hash';

export interface OpeningName { eco: string; name: string }
export interface Book {
  name(epd: string): OpeningName | undefined;
  has(epd: string): boolean;
  /** Nombre de lignes connues qui passent par cette position. */
  lines(epd: string): number;
}

export function parseBook(data: { names: string[]; pos: string }): Book {
  const map = new Map<string, [number, number]>();
  for (const e of data.pos.split(';')) {
    const [h, n, l] = e.split(',');
    map.set(h, [n === '' ? -1 : parseInt(n, 36), parseInt(l, 36)]);
  }
  const at = (epd: string) => map.get(hashEpd(epd));
  return {
    name(epd) {
      const n = at(epd)?.[0] ?? -1;
      if (n < 0) return undefined;
      const [eco, name] = data.names[n].split('|');
      return { eco, name };
    },
    has: (epd) => !!at(epd),
    lines: (epd) => at(epd)?.[1] ?? 0,
  };
}

let loading: Promise<Book> | undefined;
export function loadBook(): Promise<Book> {
  loading ??= fetch(`${import.meta.env.BASE_URL}data/ouvertures.json`)
    .then((r) => { if (!r.ok) throw new Error('Ouvertures introuvables'); return r.json(); })
    .then(parseBook)
    .catch((e) => { loading = undefined; throw e; });
  return loading;
}
