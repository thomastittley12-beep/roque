import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/gabarito';
import '@fontsource-variable/instrument-sans';
import 'chessground/assets/chessground.base.css';
import './styles/pieces.css';
import './styles/app.css';
import { App } from './App';
import { boot } from './lib/state';
import { watchUpdates } from './lib/update';

// Après une mise à jour, une page restée ouverte peut demander un fichier qui n'existe plus : on recharge une fois.
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('recharge') ?? 0);
  if (Date.now() - last < 30_000) return;
  sessionStorage.setItem('recharge', String(Date.now()));
  location.reload();
});

// Dans la page d'un autre site, tes clics pourraient être détournés, et GitHub Pages n'accepte pas d'en-tête qui l'interdit : l'app ne s'y ouvre pas.
const framed = window.top !== window.self;
if (!framed) {
  void boot();
  watchUpdates();
}
createRoot(document.getElementById('app')!).render(<StrictMode>{framed ? <a href={location.href} target="_blank" rel="noreferrer">Ouvrir Roque</a> : <App />}</StrictMode>);
