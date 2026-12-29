import { defineConfig } from 'vite';
import type { GetManualChunk } from 'rollup';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { lodPlugin } from './tools/lod.mjs';

// versao do package.json injetada no bundle (para exibir no menu/HUD)
const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8'));

// O Babylon tem ciclos entre malhas, materiais e engine. Cada grupo leva
// suas dependências estáticas ainda sem dono, sem criar ciclos entre arquivos.
function babylonChunks(): GetManualChunk {
  const chunks = new Map<string, string>();
  return (id, { getModuleIds, getModuleInfo }) => {
    if (!chunks.size) {
      function include(path: string, group: string) {
        if (chunks.has(path)) return;
        chunks.set(path, group);
        for (const dep of getModuleInfo(path)?.importedIds ?? []) include(dep, group);
      }
      for (const [group, folders] of Object.entries({
        shaders: ['Shaders', 'ShadersWGSL'],
        engine: ['Engines', 'Maths'],
        materials: ['Meshes', 'Materials'],
      })) {
        for (const path of getModuleIds()) {
          const folder = path.split('/@babylonjs/core/')[1]?.split('/')[0];
          if (folder && folders.includes(folder)) include(path, group);
        }
      }
    }
    return chunks.get(id);
  };
}

export default defineConfig({
  base: './',
  plugins: [lodPlugin()],
  server: {
    port: 5173,
    open: false,
    watch: { ignored: ['**/release/**', '**/build/**'] },
  },
  build: {
    target: 'es2022',
    rollupOptions: { output: { manualChunks: babylonChunks() } },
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
