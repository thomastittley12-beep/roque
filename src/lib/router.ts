import { useSyncExternalStore } from 'react';

const read = (): string => location.hash.replace(/^#/, '') || '/';
const sub = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };

/** Un lien abîmé, par exemple un « % » seul, ne doit pas donner une page blanche. */
const decode = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

export interface Route { path: string; parts: string[]; query: URLSearchParams }
export function useRoute(): Route {
  const raw = useSyncExternalStore(sub, read);
  const [path, q] = raw.split('?');
  return { path, parts: path.split('/').filter(Boolean).map(decode), query: new URLSearchParams(q) };
}
/** Une liste écrite dans un lien, coupée : démesurée, elle figerait l'app. La plus longue partie de tournoi fait 538 demi-coups. */
export const listOf = (query: URLSearchParams, key: string): string[] => (query.get(key) ?? '').split(',', 600).filter(Boolean);

let depth = 0;
export function go(path: string, replace = false): void {
  if (replace) location.replace(`#${path}`);
  else { depth++; location.hash = path; }
}
/** Retour naturel dans l'app, ou page parente si on est arrivé directement ici. */
export function back(parent = '/'): void {
  if (depth > 0) { depth--; history.back(); } else go(parent, true);
}
