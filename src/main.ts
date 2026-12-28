import { WebGPUEngine } from '@babylonjs/core';
import { Game } from './game';

async function boot(): Promise<void> {
  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const menu = document.getElementById('menu')!;

  try {
    const supported = await WebGPUEngine.IsSupportedAsync;
    const game = new Game(canvas, supported);
    if (!supported) console.warn('WebGPU indisponivel, usando fallback WebGL2.');
    await game.init();
  } catch (err) {
    console.error(err);
    menu.querySelector('.play')!.textContent = 'NAO FOI POSSIVEL INICIAR O RENDERIZADOR';
  }
}

void boot();