import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages projektoldal: https://<user>.github.io/oprezh/
// A `base` ezért a repónév. A build a repó gyökerének docs/ mappájába kerül,
// mert a Pages a main ág /docs mappáját publikálja.
export default defineConfig({
  plugins: [react()],
  base: '/oprezh/',
  build: {
    outDir: '../docs',
    emptyOutDir: true,
  },
});
