import { toast } from '../state';

const linkTo = (path: string): string => `${location.origin}${location.pathname}#${path}`;

/** Envoie un lien par le menu du téléphone, ou le copie. */
export async function share(text: string, path: string): Promise<void> {
  const url = linkTo(path);
  if (navigator.share) {
    try { await navigator.share({ title: 'Roque', text, url }); return; } catch (e) { if (e instanceof Error && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Lien copié. Colle-le dans un message.', 'ok'); } catch { prompt('Copie ce lien :', url); }
}
export const invite = (name: string): Promise<void> => share('Joue aux échecs avec moi sur Roque, c’est gratuit !', `/ajouter/${encodeURIComponent(name)}`);
