// ---------------------------------------------------------------------------
// Diagnostico de apresentacao WebGL: roda testes no navegador e mostra no menu
// um relatorio com o passo a passo para o usuario corrigir (ex: Firefox sem
// WebRender nao apresenta canvas WebGL -> tela preta).
//
// Uma pagina web NAO pode alterar configuracoes do navegador (seguranca), mas
// pode detectar o problema e orientar o usuario (ou, no nosso caso, ja aplicar
// workarounds no codigo quando possivel).
// ---------------------------------------------------------------------------

export interface DiagResult {
  ok: boolean;          // tudo Apresentando corretamente?
  title: string;        // titulo curto do diagnostico
  detail: string;       // detalhe tecnico
  fix?: string;         // passo a passo para o usuario (undefined se ok)
  gpu: string;          // renderer GPU
  presented: boolean;   // o canvas WebGL foi apresentado?
}

/** Cria um canvas WebGL2 de teste, pinta de verde e le o pixel central. */
function testPresent(): { presented: boolean; gpu: string; pixel: number[] } {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const gl = c.getContext('webgl2');
  if (!gl) return { presented: false, gpu: '(sem WebGL2)', pixel: [] };
  let gpu = '?';
  try { gpu = String(gl.getParameter(0x1F01)); } catch { /* ignora */ }
  // render loop simples: clear verde a cada frame (alguns compositores so
  // apresentam se houver render continuo)
  gl.clearColor(0, 1, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const px = new Uint8Array(4);
  gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // presented = o buffer tem verde E (heuristica) o compositor deve apresentar.
  // Se o buffer tem verde mas a tela fica preta, o readPixels ainda assim le
  // verde — entao usamos uma heuristica de compositor abaixo.
  return { presented: px[1] > 200 && px[0] < 50, gpu, pixel: [px[0], px[1], px[2], px[3]] };
}

function isFirefox(): boolean {
  return typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent);
}

/**
 * Diagnostica a apresentacao WebGL e devolve um resultado com instrucao.
 */
export function diagnose(): DiagResult {
  const { presented, gpu } = testPresent();
  const firefox = isFirefox();
  const software = /swiftshader|software|llvmpipe/i.test(gpu);

  if (!presented) {
    return {
      ok: false,
      title: 'NAO FOI POSSIVEL DETECTAR APRESENTACAO WEBGL',
      detail: 'gpu: ' + gpu,
      gpu,
      presented: false,
      fix: firefox
        ? 'Firefox sem WebRender (compositor) nao apresenta canvas WebGL (tela preta). ' +
          'Corrija em about:config: defina gfx.webrender.all = true e reinicie o Firefox. ' +
          'Se nao resolver, ative a aceleracao de hardware em Configura > Desempenho.'
        : 'Seu navegador/driver nao esta apresentando o canvas WebGL. ' +
          'Tente: atualizar o navegador, ativar aceleracao de hardware, ou usar Chrome/Edge.',
    };
  }
  if (software) {
    return {
      ok: false,
      title: 'GPU POR SOFTWARE (SwiftShader) DETECTADA',
      detail: 'gpu: ' + gpu,
      gpu,
      presented: true,
      fix: 'O navegador esta renderizando por software (lento/instavel). ' +
        'Ative a aceleracao de hardware nas configuracoes do navegador e reinicie.',
    };
  }
  // Firefox com GPU real: o readPixels le verde (buffer ok), mas o compositor
  // antigo (sem WebRender) pode ainda assim nao apresentar. Como nao da para
  // detectar isso via JS, sempre lembramos do WebRender no Firefox.
  if (firefox) {
    return {
      ok: true,
      title: 'WEBGL OK (GPU real)',
      detail: 'gpu: ' + gpu,
      gpu,
      presented: true,
      fix: 'Se a tela do jogo estiver PRETA no Firefox, ative o WebRender: ' +
        'about:config -> gfx.webrender.all = true -> reinicie o Firefox. ' +
        '(O jogo ja usa preserveDrawingBuffer como workaround.)',
    };
  }
  return {
    ok: true,
    title: 'APRESENTACAO WEBGL OK',
    detail: 'gpu: ' + gpu,
    gpu,
    presented: true,
  };
}