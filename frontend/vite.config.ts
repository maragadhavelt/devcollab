import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The backend URL is resolved at build time. For local dev we hit the
// Vite dev server proxy at /api and /ws which forwards to localhost:4000;
// for production (Vercel) we read VITE_API_BASE_URL from the environment.
const backendUrl = process.env.VITE_API_BASE_URL ?? '';

export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify(backendUrl),
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/healthz': 'http://localhost:4000',
      '/ws': {
        target: 'ws://localhost:4000',
        ws: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
});
