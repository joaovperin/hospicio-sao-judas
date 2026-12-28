import { defineConfig } from 'vite';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// versao do package.json injetada no bundle (para exibir no menu/HUD)
const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8'));

export default defineConfig({
  base: './',
  server: { port: 5173, open: false },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});