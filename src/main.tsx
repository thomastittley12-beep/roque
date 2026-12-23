import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/gabarito';
import '@fontsource-variable/instrument-sans';
import 'chessground/assets/chessground.base.css';
import './styles/pieces.css';
import './styles/app.css';
import { App } from './App';
import { boot } from './lib/state';

void boot();
createRoot(document.getElementById('app')!).render(<StrictMode><App /></StrictMode>);
