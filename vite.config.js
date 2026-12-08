import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'client',
  publicDir: 'public',
  build: {
    outDir: '../public',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 2200,
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': 'http://localhost:5174',
      '/media': 'http://localhost:5174',
      '/audio': 'http://localhost:5174',
      '/thumbs': 'http://localhost:5174',
      '/fonts': 'http://localhost:5174',
    },
  },
  optimizeDeps: {
    include: ['three'],
  },
});
