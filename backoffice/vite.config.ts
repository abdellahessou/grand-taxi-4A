/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * D2 a (5D) : en développement, Vite redirige /api vers l'API (port 3000) ; en production,
 * nginx fait la même chose. Le navigateur ne voit qu'une origine : pas de CORS à ouvrir.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5590,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        rewrite: (chemin) => chemin.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/preparation.ts'],
    css: false,
  },
});
