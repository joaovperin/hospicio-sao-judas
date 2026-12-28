import { defineConfig } from 'vite';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// versao do package.json injetada no bundle (para exibir no menu/HUD)
const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8'));

export default defineConfig({
  base: './',
  server: { port: 5173, open: false },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    // nao gera sourcemap no build de release (menor bundle, sem warning)
    sourcemap: false,
  },
  // deps pre-bundladas (Babylon) nao tem "sources" no mapa: o Firefox reclama
  // "No sources are declared in this source map". Desligamos o inline de
  // sourcemap dos deps no dev para os warnings sumirem.
  css: { devSourcemap: false },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});