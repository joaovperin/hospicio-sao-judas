import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const height = Number(process.argv[2] ?? 1080);
const fullGeometry = process.argv.includes('--no-lod');
if (![1080, 900, 720, 540].includes(height)) throw new Error('Use 1080, 900, 720 ou 540.');
const server = await createServer({ server: { host: '127.0.0.1', open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--mute-audio', '--force_low_power_gpu'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const fail = error => {
    console.error(error);
    process.exitCode = 1;
  };
  page.on('pageerror', fail);
  page.on('console', message => {
    if (message.type() === 'error') fail(message.text());
    if (message.text().includes('[gpu]')) console.log(message.text());
  });
  await page.addInitScript(() => localStorage.setItem('hospicio_gore', 'FULL'));
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator('#fpsToggle').click({ timeout: 60000 });
  if (height !== 1080) {
    const button = page.locator('#resolutionToggle');
    for (let i = 0; i < 3 && !(await button.innerText()).includes(height + 'p'); i++) await button.click();
  }
  await page.locator('.play').click();
  const rows = await page.evaluate(async ({ height, fullGeometry }) => {
    const game = window.__game;
    const { engine, camera, scene } = game;
    if (!engine.isWebGPU) throw new Error('O benchmark requer WebGPU.');
    // Alterar apenas a seleção por cobertura mantém materiais, descarte
    // de faces traseiras, geometria compartilhada e sombras comparáveis.
    const levels = scene.meshes.filter(m => m.hasLODLevels).flatMap(m => m.getLODLevels());
    if (!levels.length) throw new Error('Nenhum nível de detalhe carregado.');
    if (fullGeometry) for (const level of levels) level.distanceOrScreenCoverage = 0;
    if (engine.getRenderHeight(true) !== height) throw new Error('Resolução interna incorreta.');
    const queue = engine._device.queue;
    const results = [];
    for (const [local, x, z, yaw, light] of [
      ['Entrada', 0, 1.5, 0, false],
      ['Entrada com lanterna', 0, 1.5, 0, true],
      ['Porta da necropsia', 0, 14.4, -Math.PI / 2, true],
      ['Enfermaria', 6, 30, 0.9, true],
      ['Porta da enfermaria', 0, 32, Math.PI / 2, true],
      ['Volta', 0, 35, Math.PI, false],
    ]) {
      camera.position.set(x, 1.62, z);
      camera.rotation.y = yaw;
      if (game.flashlightOn !== light) game.toggleFlashlight();
      await new Promise(resolve => setTimeout(resolve, 400));
      const start = performance.now();
      const frame = engine.frameId;
      await new Promise(resolve => setTimeout(resolve, 1500));
      const fps = (engine.frameId - frame) * 1000 / (performance.now() - start);

      // Somente no benchmark. Mede a vazão sem esperar a próxima atualização
      // do monitor. Limita a dois quadros em voo e aguarda a GPU no fim.
      engine.stopRenderLoop();
      await queue.onSubmittedWorkDone();
      const begin = performance.now();
      let last;
      const count = 150;
      for (let i = 0; i < count; i++) {
        engine.beginFrame();
        try { scene.render(); } finally { engine.endFrame(); }
        const submitted = queue.onSubmittedWorkDone();
        await last;
        last = submitted;
      }
      await last;
      const throughput = count * 1000 / (performance.now() - begin);
      results.push({ local, 'FPS no loop': Math.round(fps), 'quadros/s em lote': Math.round(throughput) });
      engine.runRenderLoop(game.renderFrame);
    }
    return results;
  }, { height, fullGeometry });
  console.log(fullGeometry ? 'Geometria próxima em todas as distâncias' : 'Detalhe por cobertura na tela');
  console.log(`3D em ${height}p, janela em 1080p, gore FULL, FPS Livre`);
  console.table(rows);
} finally {
  await browser?.close();
  await server.close();
}
