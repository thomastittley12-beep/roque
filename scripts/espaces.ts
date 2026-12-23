import type { Plugin } from 'vite';

interface Node { type?: string; start?: number; end?: number; value?: unknown; [k: string]: unknown }

/** Espaces insécables du français, posées à la compilation dans les textes : le code reste lisible et aucune ligne ne commence par « : » ou « ? ». */
export function espaces(): Plugin {
  return {
    name: 'espaces-insecables',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      const file = id.split('?')[0];
      if (!/\/src\/.*\.tsx?$/.test(file) || file.endsWith('.d.ts')) return null;
      const ast = this.parse(code, { lang: file.endsWith('x') ? 'tsx' : 'ts' }) as unknown as Node;
      const spots = new Set<number>();
      const visit = (n: unknown): void => {
        if (Array.isArray(n)) { n.forEach(visit); return; }
        if (!n || typeof n !== 'object') return;
        const x = n as Node;
        if ((x.type === 'Literal' && typeof x.value === 'string') || x.type === 'TemplateElement' || x.type === 'JSXText') {
          const text = code.slice(x.start!, x.end!);
          // Un caractère remplace un caractère : les positions du fichier ne bougent pas.
          for (const m of text.matchAll(/ (?=[:;!?»%](?!\w)|Mo\b)|(?<=«) /g)) spots.add(x.start! + m.index);
          return;
        }
        for (const k in x) if (k !== 'type') visit(x[k]);
      };
      visit(ast);
      if (!spots.size) return null;
      return { code: code.split('').map((c, i) => (spots.has(i) ? '\u00a0' : c)).join(''), map: null };
    },
  };
}
