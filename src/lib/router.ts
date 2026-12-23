import { useSyncExternalStore } from 'react';

const read = (): string => location.hash.replace(/^#/, '') || '/';
const sub = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };

export interface Route { path: string; parts: string[]; query: URLSearchParams }
export function useRoute(): Route {
  const raw = useSyncExternalStore(sub, read);
  const [path, q] = raw.split('?');
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}
let depth = 0;
export function go(path: string, replace = false): void {
  if (replace) location.replace(`#${path}`);
  else { depth++; location.hash = path; }
}
/** Retour naturel dans l'app, ou page parente si on est arrivé directement ici. */
export function back(parent = '/'): void {
  if (depth > 0) { depth--; history.back(); } else go(parent, true);
}
