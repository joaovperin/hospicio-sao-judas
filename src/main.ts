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

function isFirefox(): boolean {
  return typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent);
}

async function boot(): Promise<void> {
  const originalCanvas = document.getElementById('renderCanvas') as HTMLCanvasElement;

  // No Firefox pulamos o WebGPU: o suporte da Babylon a WebGPU no Firefox e
  // instavel (pode "meio funcionar" e renderizar tela preta sem lancar erro).
  // O WebGL2 do Firefox e solido, entao vamos direto para ele.
  const tryWebGPU = !isFirefox();

  // 1) WebGPU de verdade (probe de adapter+device evita erros em navegadores
  //    que expõem navigator.gpu mas nao suportam a engine da Babylon)
  if (tryWebGPU && await webgpuUsable()) {
    try {
      const game = new Game(originalCanvas, true);
      await game.init();
      return; // sucesso com WebGPU
    } catch (e) {
      console.info('Engine WebGPU da Babylon falhou; usando WebGL2. Motivo:', e);
    }
  } else {
    console.info('WebGPU nao disponivel (ou Firefox); usando WebGL2.');
  }

  // 2) fallback WebGL2: usa um canvas NOVO. Um canvas ja tentado por uma
  //    engine WebGPU fica em estado inconsistente e nao pode ser reusado
  //    (foi isso que causou a tela preta no Firefox).
  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.id = 'renderCanvas';
  fallbackCanvas.style.cssText = originalCanvas.style.cssText;
  originalCanvas.replaceWith(fallbackCanvas);

  try {
    const game = new Game(fallbackCanvas, false);
    await game.init();
  } catch (e) {
    console.error('Falha total do renderizador (WebGPU e WebGL2):', e);
    showError(e instanceof Error ? e.message : String(e));
  }
}

void boot();