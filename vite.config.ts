import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { csp } from './scripts/csp';
import { espaces } from './scripts/espaces';

export default defineConfig({
  base: './',
  plugins: [
    espaces(),
    csp(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        id: 'roque', name: 'Roque', short_name: 'Roque', lang: 'fr', dir: 'ltr',
        description: "Entraîneur d'échecs : analyse de parties, coach et problèmes.",
        start_url: './', scope: './', display: 'standalone', orientation: 'portrait',
        background_color: '#262421', theme_color: '#262421',
        icons: [
          { src: 'icones/192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icones/512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icones/masque.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png}', 'data/*.json', 'engine/*.wasm'],
        // Maia a son propre cache ; les problèmes sont gardés au fur et à mesure.
        globIgnores: ['**/ort-*', 'maia/**', 'puzzles/**'],
        maximumFileSizeToCacheInBytes: 6_000_000,
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.includes('/puzzles/'), handler: 'StaleWhileRevalidate', options: { cacheName: 'problemes', expiration: { maxEntries: 400 } } },
          { urlPattern: ({ url }) => /\/ort-.*\.(wasm|mjs)$/.test(url.pathname), handler: 'CacheFirst', options: { cacheName: 'onnx', expiration: { maxEntries: 4 } } },
        ],
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  worker: { format: 'es' },
});
