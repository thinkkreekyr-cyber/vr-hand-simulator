import { defineConfig } from 'vite';

export default defineConfig({
  base: '/vr-hand-simulator/',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
  server: {
    port: 8080,
    open: true,
  },
});
