import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const height = Number(process.argv.slice(2).find(arg => /^\d+$/.test(arg)) ?? 1080);
const gpuTime = process.argv.includes('--gpu-time');
const motion = process.argv.includes('--motion');
const vendor = process.argv.find(arg => arg.startsWith('--vendor='))?.slice(9).toLowerCase();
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
  if (vendor) {
    // Confirmar o adaptador antes mesmo de iniciar a cena ou carregar os ativos.
    await page.route('**/__gpu_probe', route => route.fulfill({ contentType: 'text/html', body: '<title>GPU</title>' }));
    await page.goto(new URL('__gpu_probe', server.resolvedUrls.local[0]).href);
    const detected = await page.evaluate(async () =>
      (await navigator.gpu?.requestAdapter({ powerPreference: 'low-power' }))?.info?.vendor);
    if (detected?.toLowerCase() !== vendor) throw new Error('Adaptador não confirmado: ' + detected);
  }
  await page.addInitScript(({ gpuTime, vendor }) => {
    localStorage.setItem('hospicio_gore', 'FULL');
    if (vendor) localStorage.setItem('hospicio_gpu_pref', 'low-power');
    if (!gpuTime && !vendor) return;
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = function (options = {}) {
      if (vendor && this.info?.vendor?.toLowerCase() !== vendor) throw new Error('GPU diferente da solicitada.');
      if (!gpuTime) return request.call(this, options);
      if (!this.features.has('timestamp-query')) throw new Error('GPU sem timestamp-query.');
      const features = new Set(options.requiredFeatures ?? []);
      features.add('timestamp-query');
      return request.call(this, { ...options, requiredFeatures: [...features] });
    };
  }, { gpuTime, vendor });
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator('#fpsToggle').click({ timeout: 60000 });
  if (height !== 1080) {
    const button = page.locator('#resolutionToggle');
    for (let i = 0; i < 3 && !(await button.innerText()).includes(height + 'p'); i++) await button.click();
  }
  await page.locator('.play').click();
  const rows = await page.evaluate(async ({ height, fullGeometry, gpuTime, vendor, motion }) => {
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
    if (vendor && engine.getInfo().vendor.toLowerCase() !== vendor) throw new Error('Adaptador em uso incorreto.');
    // O relógio da GPU mede o trabalho dos passes, sem incluir as esperas
    // entre quadros. O loop normal continua ativo e a leitura ocorre só no fim.
    async function profilePasses() {
      const device = engine._device;
      if (!device.features.has('timestamp-query')) throw new Error('Timestamps indisponíveis.');
      const capacity = 2048;
      const querySet = device.createQuerySet({ type: 'timestamp', count: capacity });
      const size = capacity * 8;
      const resolve = device.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      const read = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const proto = GPUCommandEncoder.prototype;
      const begin = proto.beginRenderPass;
      let used = 0;
      let incomplete = false;
      const ends = [];
      try {
        proto.beginRenderPass = function (descriptor) {
          if (descriptor.timestampWrites || used + 2 > capacity) {
            incomplete = true;
            return begin.call(this, descriptor);
          }
          const timestampWrites = { querySet, beginningOfPassWriteIndex: used++, endOfPassWriteIndex: used++ };
          return begin.call(this, { ...descriptor, timestampWrites });
        };
        const start = performance.now();
        for (let i = 0; i < 48; i++) {
          await new Promise(done => engine.onEndFrameObservable.addOnce(done));
          ends.push(used);
        }
        const fps = ends.length * 1000 / (performance.now() - start);
        proto.beginRenderPass = begin;
        if (incomplete || !used) throw new Error('Coleta de passes incompleta.');
        const encoder = device.createCommandEncoder();
        encoder.resolveQuerySet(querySet, 0, used, resolve, 0);
        encoder.copyBufferToBuffer(resolve, 0, read, 0, used * 8);
        queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const times = new BigUint64Array(read.getMappedRange());
        let index = 0;
        const totals = ends.map(end => {
          let ticks = 0n;
          for (; index < end; index += 2) {
            const delta = times[index + 1] - times[index];
            if (delta < 0n) throw new Error('Relógio da GPU inválido.');
            ticks += delta;
          }
          if (!ticks) throw new Error('Quadro sem timestamps válidos.');
          return Number(ticks) / 1e6;
        }).sort((a, b) => a - b);
        const percentile = q => +totals[Math.ceil(q * totals.length) - 1].toFixed(2);
        return { 'FPS no loop': Math.round(fps), 'GPU p50 ms': percentile(0.5),
          'GPU p95 ms': percentile(0.95), 'acima de 8,33 ms': totals.filter(t => t > 1000 / 120).length };
      } finally {
        proto.beginRenderPass = begin;
        querySet.destroy();
        read.destroy();
        resolve.destroy();
      }
    }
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
      // Mesma trajetória angular por quadro em todas as máquinas.
      let step = 0;
      const sweep = motion && scene.onBeforeRenderObservable.add(() => {
        camera.rotation.y = yaw + 0.16 * Math.sin(step++ * Math.PI / 24);
      });
      await new Promise(resolve => setTimeout(resolve, 400));
      if (gpuTime) {
        results.push({ local, ...await profilePasses() });
        if (sweep) scene.onBeforeRenderObservable.remove(sweep);
        continue;
      }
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
      if (sweep) scene.onBeforeRenderObservable.remove(sweep);
      engine.runRenderLoop(game.renderFrame);
    }
    return results;
  }, { height, fullGeometry, gpuTime, vendor, motion });
  console.log(fullGeometry ? 'Geometria próxima em todas as distâncias' : 'Detalhe por cobertura na tela');
  console.log(`3D em ${height}p, janela em 1080p, gore FULL, FPS Livre`);
  if (motion) console.log('Câmera girando ±0,16 rad em ciclos de 48 quadros.');
  if (gpuTime) console.log('Soma dos passes de renderização por quadro, 48 quadros por posição.');
  console.table(rows);
} finally {
  await browser?.close();
  await server.close();
}
