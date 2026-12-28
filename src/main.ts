import { Game } from './game';

// Probe REAL de WebGPU: alguns navegadores (ex: Firefox) tem navigator.gpu
// mas falham na criacao do device/engine da Babylon. Testamos adapter + device
// de verdade antes de decidir qual engine usar.
async function webgpuUsable(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
  if (!gpu) return false;
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return false;
    const device = await adapter.requestDevice();
    device.destroy?.();
    return true;
  } catch {
    return false;
  }
}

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

  // 1) WebGPU de verdade (probe de adapter+device evita erros em navegadores
  //    que expõem navigator.gpu mas nao suportam a engine da Babylon)
  if (await webgpuUsable()) {
    try {
      const game = new Game(canvas, true);
      await game.init();
      return; // sucesso com WebGPU
    } catch (e) {
      console.info('Engine WebGPU da Babylon falhou; usando WebGL2. Motivo:', e);
    }
  } else {
    console.info('WebGPU nao disponivel; usando WebGL2.');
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