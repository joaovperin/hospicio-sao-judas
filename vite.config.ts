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
    // release sem sourcemap (bundle menor). O dev (vite) gera sourcemap
    // automaticamente para o codigo do projeto (facilita debug).
    sourcemap: false,
  },
  // No dev: sourcemap do NOSSO codigo (debug), mas NAO dos deps pre-bundlados
  // (Babylon). Os deps geram mapas sem "sources" e o Firefox reclama
  // "No sources are declared in this source map". esbuild.minify identado +
  // sourcemap inline so no dev; o optimizeDeps nao gera mapa.
  css: { devSourcemap: false },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});