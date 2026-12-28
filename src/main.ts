import { Game } from './game';
import { diagnose } from './diagnostics';
import { initLogger, logInfo, logDebug, isElectron } from './logger';

// logger central (gudangjs): config antes de tudo
initLogger();
logInfo('ambiente:', isElectron() ? 'electron (exe)' : 'browser', '| nivel de log configurado');

// ---------------------------------------------------------------------------
// Patch: WEBGL_debug_renderer_info esta DEPRECEADO no Firefox (warning no
// console: "use RENDERER"). A Babylon ainda chama gl.getExtension(
// "WEBGL_debug_renderer_info") para ler vendor/renderer da GPU. Interceptamos
// getExtension e, quando pedirem essa ext, devolvemos um wrapper que le via
// gl.getParameter(RENDERER/VENDOR) — o caminho nao deprecado que o Firefox
// sugere. Assim o aviso some e a info continua disponivel. Inofensivo: se a
// ext ja existir (Chrome), passthrough normal.
// ---------------------------------------------------------------------------
function patchDebugRendererInfo(): void {
  if (typeof WebGL2RenderingContext === 'undefined') return;
  const proto = WebGL2RenderingContext.prototype as unknown as {
    getExtension: (name: string) => unknown;
  };
  const origGetExtension = proto.getExtension;
  proto.getExtension = function (this: WebGL2RenderingContext, name: string): unknown {
    // Firefox deprecou WEBGL_debug_renderer_info: chamá-la dispara o warning
    // "use RENDERER". Entao NAO chamamos a original para essa ext; devolvemos
    // um wrapper que le via getParameter(RENDERER/VENDOR) — o caminho nao
    // deprecado que o Firefox sugere. Outras exts seguem o fluxo normal.
    if (name === 'WEBGL_debug_renderer_info') {
      // usa os ENUMS NUMERICOS diretos do WebGL (VENDOR=0x1F00, RENDERER=0x1F01).
      // this.VENDOR/this.RENDERER pode vir undefined em alguns contextos e
      // causa "getParameter: Invalid enum value 0".
      let vendor = '';
      let renderer = '';
      try { vendor = String(this.getParameter(0x1F00)); } catch { /* ignora */ }
      try { renderer = String(this.getParameter(0x1F01)); } catch { /* ignora */ }
      return {
        UNMASKED_VENDOR_WEBGL: vendor,
        UNMASKED_RENDERER_WEBGL: renderer,
      };
    }
    return origGetExtension.call(this, name);
  };
}
patchDebugRendererInfo();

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
  const originalCanvas = document.getElementById('renderCanvas') as HTMLCanvasElement;

  // Tentamos WebGPU PRIMEIRO em qualquer navegador (incluindo Firefox): o
  // WebGPU apresenta corretamente, enquanto o WebGL2 do Firefox pode nao
  // apresentar (compositor antigo sem WebRender -> tela preta). O probe
  // webgpuUsable() evita navegadores que expoem navigator.gpu mas nao tem a
  // engine da Babylon; se falhar, caimos no fallback WebGL2.
  // 1) WebGPU de verdade (probe de adapter+device evita erros em navegadores
  //    que expõem navigator.gpu mas nao suportam a engine da Babylon)
  if (await webgpuUsable()) {
    try {
      const game = new Game(originalCanvas, true);
      await game.init();
      return; // sucesso com WebGPU
    } catch (e) {
      console.info('Engine WebGPU da Babylon falhou; usando WebGL2. Motivo:', e);
    }
  } else {
    console.info('WebGPU nao disponivel; usando WebGL2.');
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
    // diagnostico de apresentacao: se o navegador nao apresenta o canvas WebGL
    // (ex: Firefox sem WebRender -> tela preta), mostra o aviso com o passo a
    // passo para o usuario corrigir. Nao bloqueia o jogo (o workaround em
    // codigo pode resolver); o aviso e informativo. Mostra tambem quando ha uma
    // dica (fix) mesmo com ok=true (ex: lembrete do WebRender no Firefox).
    const diag = diagnose();
    if (!diag.ok || diag.fix) {
      console.warn('[diag]', diag.title, '|', diag.detail, diag.fix ? ('\nCORRECAO: ' + diag.fix) : '');
      showDiagWarning(diag);
    }
  } catch (e) {
    console.error('Falha total do renderizador (WebGPU e WebGL2):', e);
    showError(e instanceof Error ? e.message : String(e));
  }
}

/** Mostra um aviso de diagnostico no menu (nao bloqueia o jogo). */
function showDiagWarning(diag: { title: string; detail: string; fix?: string }): void {
  try {
    const menu = document.getElementById('menu');
    if (!menu) return;
    const box = document.createElement('div');
    box.style.cssText =
      'position:absolute;left:50%;bottom:24px;transform:translateX(-50%);max-width:80vw;' +
      'background:rgba(40,10,10,0.92);border:1px solid #7d1f1f;color:#d8c8c0;' +
      'padding:12px 18px;font-size:12px;line-height:1.5;z-index:30;cursor:pointer;';
    box.innerHTML =
      '<strong style="color:#e08080;letter-spacing:0.1em;">' + diag.title + '</strong><br>' +
      '<span style="color:#a89890;">' + diag.detail + '</span>' +
      (diag.fix ? '<br><span style="color:#c8b8a8;">' + diag.fix + '</span>' : '') +
      '<br><span style="color:#6a5f58;font-size:10px;">(clique para fechar)</span>';
    box.addEventListener('click', () => box.remove());
    menu.appendChild(box);
  } catch { /* ignora */ }
}

void boot();