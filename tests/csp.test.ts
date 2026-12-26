import { describe, expect, it } from 'vitest';
import { CSP, csp } from '../scripts/csp';

describe('politique de sécurité du contenu', () => {
  const regles = Object.fromEntries(CSP.split('; ').map((r) => { const [k, ...v] = r.split(' '); return [k, v]; }));
  it('n’autorise aucun code écrit dans la page ni venu d’ailleurs', () => {
    expect(regles['default-src']).toEqual(["'self'"]);
    expect(regles['script-src']).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    for (const k of ['object-src', 'frame-src', 'base-uri', 'form-action']) expect(regles[k], k).toEqual(["'none'"]);
    expect(CSP).not.toMatch(/unsafe-inline|unsafe-eval'(?<!wasm-unsafe-eval')|\*|http:|blob:/);
  });
  it('n’envoie de données qu’aux quatre adresses utiles', () => {
    expect(regles['connect-src'].slice(1).map((u) => new URL(u).host.replace(/^\w{20}\./, ''))).toEqual(['supabase.co', 'supabase.co', 'api.chess.com', 'lichess.org']);
    expect(regles['connect-src'].slice(1).every((u) => /^(https|wss):/.test(u))).toBe(true);
  });
  it('passe avant tout le reste de la page', () => {
    const { handler } = csp().transformIndexHtml as unknown as { handler: () => object[] };
    expect(handler()).toEqual([{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }]);
  });
});
