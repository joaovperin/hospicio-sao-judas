import { Game } from './game';
import { diagnose } from './diagnostics';
import { initLogger, logInfo, isElectron } from './logger';
import { loadGpuPref, prefLabel } from './gpu';

// logger central (gudangjs): config antes de tudo
initLogger();
logInfo(`ambiente: ${isElectron() ? 'electron (exe)' : 'browser'}`);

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

  const pref = loadGpuPref();
  const request = window.gpuSettings ? 'auto' : pref;
  logInfo(`[gpu] preferência: ${prefLabel(pref)}`);
  // O próprio initAsync negocia os limites com o adaptador. Evita criar
  // outro dispositivo temporário no boot.
  if (navigator.gpu) {
    try {
      const game = new Game(originalCanvas, true, undefined, request);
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
    const game = new Game(fallbackCanvas, false, undefined, request);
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
