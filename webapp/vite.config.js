import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// A `base` relatív, hogy GitHub Pages projektoldalon (/<repo>/) is működjön.
// Ha user/organization page-re (gyökér) kerül, állítsd '/'-re.
export default defineConfig({
  plugins: [react()],
  base: './',
});
