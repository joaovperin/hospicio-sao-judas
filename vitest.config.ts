import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // O happy-dom fornece localStorage isolado. O Node recente tenta abrir
    // também o seu próprio armazenamento sem arquivo configurado.
    poolOptions: {
      forks: {
        execArgv: process.allowedNodeEnvironmentFlags.has('--no-experimental-webstorage')
          ? ['--no-experimental-webstorage'] : [],
      },
    },
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
