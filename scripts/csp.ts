import type { Plugin } from 'vite';
import { SUPABASE_URL } from '../src/lib/db/account';

/**
 * Politique de sécurité du contenu. Si un texte piégé arrivait un jour dans la page, il ne pourrait ni lancer de code,
 * ni envoyer la session à un autre site. GitHub Pages n'accepte pas d'en-tête : elle est écrite dans la page.
 */
export const CSP = Object.entries({
  'default-src': "'self'",
  // WebAssembly : Stockfish et Maia tournent dans des workers, auxquels certains navigateurs appliquent la politique de la page.
  'script-src': "'self' 'wasm-unsafe-eval'",
  'style-src': "'self'",
  'img-src': "'self' data:",
  'connect-src': `'self' ${SUPABASE_URL} ${SUPABASE_URL.replace('https:', 'wss:')} https://api.chess.com https://lichess.org`,
  'object-src': "'none'",
  'frame-src': "'none'",
  'base-uri': "'none'",
  'form-action': "'none'",
}).map(([k, v]) => `${k} ${v}`).join('; ');

/** Seulement à la construction : le serveur de développement a besoin de scripts écrits dans la page. */
export function csp(): Plugin {
  return {
    name: 'politique-de-securite',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
    },
  };
}
