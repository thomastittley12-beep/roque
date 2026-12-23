import { useQueue } from './review/queue';

/** Écrans où recharger ne fait rien perdre. */
const CALM = new Set(['', 'parties', 'jouer', 'puzzles', 'entrainer', 'ouvertures', 'finales', 'stats', 'reglages', 'apropos', 'amis']);
const calm = (): boolean =>
  CALM.has(location.hash.replace(/^#?\/?/, '').split('?')[0]) && !useQueue.getState().total
  && !document.querySelector('dialog[open]') && !document.activeElement?.matches('input, textarea');

/** Une nouvelle version s'installe en arrière-plan, puis remplace l'ancienne dès que rien n'est en cours. */
export function watchUpdates(): void {
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!sw) return;
  let known = !!sw.controller;
  let waiting = false;
  const swap = () => { if (waiting && calm()) location.reload(); };
  sw.addEventListener('controllerchange', () => { waiting = known; known = true; swap(); });
  addEventListener('hashchange', swap);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void sw.getRegistration().then((r) => r?.update()).catch(() => undefined);
  });
}
