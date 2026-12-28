import { WebGPUEngine } from '@babylonjs/core';
import { Game } from './game';

function showError(detail: string): void {
  const menu = document.getElementById('menu')!;
  const play = menu.querySelector<HTMLElement>('.play')!;
  const hint = menu.querySelector<HTMLElement>('.hint')!;
  play.textContent = 'NAO FOI POSSIVEL INICIAR O RENDERIZADOR';
  play.style.animation = 'none';
  play.style.borderColor = '#7d1f1f';
  play.style.color = '#7d1f1f';
  hint.textContent = 'Detalhe: ' + detail;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;

  // 1) tenta WebGPU
  try {
    const supported = await WebGPUEngine.IsSupportedAsync;
    if (supported) {
      const game = new Game(canvas, true);
      await game.init();
      return; // sucesso
    }
    console.warn('WebGPU nao disponivel neste navegador; usando fallback WebGL2.');
  } catch (e) {
    console.warn('Falha ao iniciar WebGPU, tentando fallback WebGL2:', e);
  }

  // 2) fallback WebGL2
  try {
    const game = new Game(canvas, false);
    await game.init();
  } catch (e) {
    console.error('Falha total do renderizador (WebGPU e WebGL2):', e);
    showError(e instanceof Error ? e.message : String(e));
  }
}

void boot();