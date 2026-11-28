import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app from https://kraemer81.github.io/illness-log/
const BASE = '/illness-log/';

export default defineConfig({
  base: BASE,
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'prompt',
      pwaAssets: { config: true },
      manifest: {
        name: 'Krankenbuch',
        short_name: 'Krankenbuch',
        description: 'Medikamente, Symptome und Fieber der Familie erfassen',
        lang: 'de',
        dir: 'ltr',
        display: 'standalone',
        orientation: 'portrait',
        start_url: BASE,
        scope: BASE,
        theme_color: '#0061a4',
        background_color: '#fdfcff',
      },
      workbox: {
        // The plugin adds manifest.webmanifest itself; globbing it too creates a
        // conflicting duplicate precache entry and breaks the SW install.
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        // Let the first service worker take control of the already-open page,
        // so it works offline right away and a later update can reload it.
        // Updates still wait for the user to accept the prompt.
        clientsClaim: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
