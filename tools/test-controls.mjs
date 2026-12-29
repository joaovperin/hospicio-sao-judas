// Integração no Chrome. O toque usa eventos do navegador, o gamepad é simulado.
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';

const vendor = process.argv.find(s => s.startsWith('--vendor='))?.slice(9).toLowerCase();
const itch = process.argv.includes('--itch');
const options = { host: '127.0.0.1', open: false };
if (itch) await access('release/itch/index.html');
const server = itch
  ? await preview({ configFile: false, build: { outDir: 'release/itch' }, preview: options })
  : await createServer({ server: options });
const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };
let browser;

async function checkMenu(frame, width, height) {
  await frame.page().setViewportSize({ width, height });
  // A mídia CSS muda antes de o evento resize atualizar o canvas e pausar o jogo.
  await frame.waitForFunction(([w, h]) => {
    const canvas = document.querySelector('#renderCanvas');
    return canvas.width === w && canvas.height === h;
  }, [width, height], { timeout: 5000 });
  const clipped = await frame.evaluate(() => {
    const menu = document.querySelector('#menu');
    const items = menu.querySelectorAll('h1, h2, .hint, button');
    return [...items].filter(item => {
      const rect = item.getBoundingClientRect();
      return rect.top < 0 || rect.left < 0 || rect.bottom > innerHeight || rect.right > innerWidth ||
        rect.width === 0 || rect.height === 0 || item.scrollWidth > item.clientWidth + 1;
    }).map(item => item.id || item.className || item.tagName);
  });
  assert.deepEqual(clipped, [], `Itens do menu fora da tela em ${width} × ${height}`);
}

async function checkGamepadMenu(frame) {
  await frame.evaluate(() => {
    const gamepad = { id: 'Xbox (XInput)', index: 0, mapping: 'standard', connected: true,
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    window.testPad = gamepad;
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad }));
  });
  const input = (x, y, button = -1) => frame.evaluate(async ([x, y, button]) => {
    const pad = window.testPad;
    pad.axes = [x, y, 0, 0];
    pad.buttons.forEach((b, i) => { b.pressed = i === button; });
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, [x, y, button]);
  await frame.locator('.play:focus').waitFor({ timeout: 5000 });
  assert.equal(await frame.locator('.play').evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
  assert.ok(await frame.locator('.play .padHint').isVisible());
  const navigate = async (x, y, target) => {
    await input(x, y);
    await input(0, 0);
    assert.ok(await frame.locator(target + ':focus').count(), 'Foco esperado em ' + target);
  };
  // Em telas baixas, o botão de jogar e os ajustes ficam lado a lado.
  await navigate(1, 0, '.settings button');
  await navigate(-1, 0, '.play');
  await checkMenu(frame, 960, 540);
  await navigate(0, 1, '.vol button:first-child');
  await navigate(1, 0, '.vol button:last-child');
  const volume = () => frame.evaluate(() => window.__game.audio.currentVolume());
  const initial = await volume();
  await input(0, 0, 0);
  await input(0, 0, 0);
  assert.ok(Math.abs(await volume() - initial - 0.1) < 0.001, 'A deve acionar uma vez por pressão');
  await navigate(0, 1, '#logLevel');
  await navigate(-1, 0, '#goreToggle');
  await navigate(0, 1, '#gpuToggle');
  await navigate(0, 1, '#fpsToggle');
  await navigate(1, 0, '#resolutionToggle');
  await navigate(0, -1, '#gpuToggle');
  await navigate(0, -1, '#goreToggle');
  await navigate(0, -1, '.vol button:first-child');
  await navigate(0, -1, '.play');
  await input(0, 0, 0);
  await frame.locator('#menu').waitFor({ state: 'hidden', timeout: 5000 });
  await input(0, 0);
  assert.equal(await frame.evaluate(() => document.pointerLockElement), null);
  await frame.page().keyboard.press('Escape');
  await frame.locator('.play:focus').waitFor({ timeout: 5000 });
  await navigate(0, 1, '.vol button');
  await input(0, 0, 9);
  await input(0, 0);
  assert.ok(Math.abs(await volume() - initial - 0.1) < 0.001, 'Start não deve ativar o ajuste selecionado');
}

async function checkSprint(frame) {
  // Comparar deslocamentos reais, corrigindo pela duração simulada dos quadros.
  const speeds = await frame.evaluate(async () => {
    const { camera, engine } = window.__game;
    const pad = window.testPad;
    pad.axes = [0, -1, 0, 0];
    const speeds = [];
    for (const button of [11, 10, -1]) {
      pad.buttons[10].pressed = button === 10;
      pad.buttons[11].pressed = button === 11;
      let start, seconds = 0;
      for (let i = 0; i < 18; i++) {
        await new Promise(resolve => engine.onEndFrameObservable.addOnce(resolve));
        if (i === 5) start = camera.position.z;
        if (i > 5) seconds += Math.min(engine.getDeltaTime() / 1000, 0.05);
      }
      speeds.push((camera.position.z - start) / seconds);
    }
    pad.axes = [0, 0, 0, 0];
    return speeds;
  });
  console.log('Deslocamento em unidades/s com R3, L3 e sem botão', speeds.map(v => v.toFixed(2)));
  const [right, left, normal] = speeds;
  assert.ok(normal > 0 && left > normal * 1.7 && Math.abs(right / normal - 1) < 0.2);
}

async function play(page, touch) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || /GPUValidationError|WebGPU uncaptured error/.test(message.text())) {
      errors.push(message.text().slice(0, 300));
    }
  });
  const url = server.resolvedUrls.local[0];
  if (vendor) {
    await page.route('**/__probe', route => route.fulfill({ contentType: 'text/html', body: '<title>GPU</title>' }));
    await page.goto(new URL('__probe', url).href);
    const detected = await page.evaluate(async () =>
      (await navigator.gpu?.requestAdapter({ powerPreference: 'low-power' }))?.info?.vendor);
    assert.equal(detected?.toLowerCase(), vendor, 'GPU de teste não confirmada');
  }
  await page.addInitScript(() => {
    localStorage.setItem('hospicio_gpu_pref', 'low-power');
    window.testPad = null;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [window.testPad] });
  });
  // Em produção, exercitar o gamepad com o jogo incorporado como no itch.io.
  const embed = itch && !touch;
  if (embed) {
    const host = createHttpServer((_, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end(`<!doctype html><style>*{margin:0;border:0}iframe{display:block;width:100vw;height:100vh}</style>
        <iframe name="game" allow="gamepad; autoplay" src="${url}"></iframe>`);
    });
    host.listen(0, 'localhost');
    try {
      await once(host, 'listening');
      await page.goto(`http://localhost:${host.address().port}/`);
    } finally {
      host.close();
    }
  } else {
    await page.goto(url);
  }
  const frame = embed ? page.frame('game') : page.mainFrame();
  assert.ok(frame);
  await frame.locator('#fpsToggle').waitFor({ state: 'attached', timeout: 60000 });
  await frame.locator('#loading').waitFor({ state: 'detached' });
  assert.equal(await frame.locator('#developerOptions').count(), itch ? 0 : 1);
  if (vendor) assert.equal(await frame.evaluate(() => window.__game.engine.getInfo().vendor.toLowerCase()), vendor);
  if (touch) {
    await frame.locator('#rotateNotice').waitFor();
    for (const [w, h] of [[480, 260], [568, 320], [640, 280], [667, 375], [915, 412], [1024, 768]]) {
      await checkMenu(frame, w, h);
    }
    await checkMenu(frame, landscape.width, landscape.height);
    await frame.locator('#rotateNotice').waitFor({ state: 'hidden' });
    await frame.locator('#fpsToggle').tap();
    await frame.locator('#resolutionToggle').tap();
    await checkMenu(frame, 480, 260);
    if (!itch) {
      await frame.locator('#developerOptions').tap();
      const panel = frame.locator('#developerPanel');
      await panel.waitFor();
      assert.equal(await panel.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      await panel.locator('form button').tap();
      await panel.waitFor({ state: 'hidden' });
    }
    await checkMenu(frame, landscape.width, landscape.height);
    await frame.locator('.play').tap();
  } else {
    await checkMenu(frame, 800, 450);
    await checkGamepadMenu(frame);
  }
  await frame.locator('#menu').waitFor({ state: 'hidden' });
  const read = (frames = 1) => frame.evaluate(async count => {
    const { camera, engine } = window.__game;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('O loop do jogo parou')), 5000);
      const observer = engine.onEndFrameObservable.add(() => {
        if (--count) return;
        engine.onEndFrameObservable.remove(observer);
        clearTimeout(timeout);
        resolve();
      });
    });
    return { z: camera.position.z, yaw: camera.rotation.y, pitch: camera.rotation.x,
      speed: camera.speed, light: window.__game.flashlight.intensity > 0 };
  }, frames);
  const start = await read(3);
  if (touch) {
    await frame.locator('#touchControls').waitFor();
    assert.equal(await frame.evaluate(() => document.pointerLockElement === null), true);
    const cdp = await page.context().newCDPSession(page);
    const send = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ id: 1, x: 130, y: 280 }]);
    await send('touchMove', [{ id: 1, x: 130, y: 247 }]);
    const walk = await read(5);
    assert.ok(walk.z > start.z && Math.abs(walk.pitch - start.pitch) < 0.001, 'Andar sem girar a câmera');
    assert.equal(walk.speed, start.speed);
    await send('touchStart', [{ id: 1, x: 130, y: 247 }, { id: 2, x: 600, y: 250 }]);
    await send('touchMove', [{ id: 1, x: 130, y: 194 }, { id: 2, x: 664, y: 196 }]);
    const moved = await read(8);
    assert.ok(moved.z > walk.z + 0.05 && moved.yaw > walk.yaw && moved.pitch < walk.pitch,
      'Dois dedos devem permitir caminhar e olhar para cima e para a direita');
    assert.ok(moved.speed > walk.speed);
    assert.equal(await frame.locator('#moveStick.sprinting').count(), 1);
    const light = frame.locator('#touchFlashlight');
    const box = await light.boundingBox();
    const fps = await frame.locator('#fps').boundingBox();
    assert.ok(box.y >= fps.y + fps.height);
    await send('touchStart', [{ id: 1, x: 130, y: 194 }, { id: 2, x: 664, y: 196 },
      { id: 3, x: box.x + box.width / 2, y: box.y + box.height / 2 }]);
    const lit = await read(4);
    assert.ok(lit.light && lit.speed === moved.speed);
    assert.equal(await light.getAttribute('aria-pressed'), 'true');
    await send('touchCancel');
    await checkStopped(read);
    assert.equal((await read()).speed, walk.speed);
    assert.equal(await frame.locator('#moveStick.sprinting').count(), 0);
    await light.tap();
    assert.equal((await read()).light, false);
    await page.setViewportSize(portrait);
    await frame.locator('#rotateNotice').waitFor();
    await frame.locator('#menu').waitFor({ timeout: 5000 });
    assert.equal(await frame.locator('#touchControls').isVisible(), false);
    await checkMenu(frame, landscape.width, landscape.height);
    await frame.locator('#rotateNotice').waitFor({ state: 'hidden' });
    await frame.locator('.play').tap();
    await frame.locator('#touchPause').tap();
    await frame.locator('#menu').waitFor();
    assert.equal(await frame.locator('#touchControls').isVisible(), false);
  } else {
    assert.equal(await frame.locator('#touchControls').isVisible(), false);
    assert.ok(await frame.locator('#hud .padHint').first().isVisible());
    await checkSprint(frame);
    await frame.evaluate(() => { window.testPad.axes = [0, -1, 0.7, -0.5]; });
    const moved = await read(8);
    assert.ok(moved.z > start.z + 0.05 && moved.yaw > start.yaw && moved.pitch < start.pitch,
      'Os dois analógicos devem funcionar com eixo vertical normal');
    const press = (l3, b) => frame.evaluate(([l3, b]) => {
      window.testPad.buttons[10].pressed = l3;
      window.testPad.buttons[1].pressed = b;
    }, [l3, b]);
    await press(true, true);
    const running = await read(6);
    assert.ok(running.speed > moved.speed && running.light);
    await press(false, true);
    const walking = await read(4);
    assert.ok(walking.speed === moved.speed && walking.light);
    await press(false, false);
    await read();
    await press(true, true);
    assert.equal((await read()).light, false);
    await frame.evaluate(() => {
      const gamepad = window.testPad;
      gamepad.connected = false;
      window.testPad = null;
      window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad }));
    });
    await checkStopped(read);
    const before = await read();
    assert.equal(before.speed, moved.speed);
    await page.keyboard.down('w');
    await page.mouse.move(400, 260);
    await page.mouse.down();
    await page.mouse.move(453, 260, { steps: 3 });
    await page.mouse.up();
    const after = await read(8);
    await page.keyboard.up('w');
    assert.ok(after.z > before.z && after.yaw !== before.yaw, 'Teclado e mouse devem continuar ativos');
  }
  assert.deepEqual(errors, []);
  console.log(touch ? 'OK: retrato, paisagem, multitoque, cancelamento e pausa' : 'OK: Xbox simulado, desconexão, teclado e mouse');
}

async function checkStopped(read) {
  // Deixar a inércia da câmera terminar.
  const a = await read(20);
  const b = await read(5);
  for (const key of ['z', 'yaw', 'pitch']) assert.ok(Math.abs(a[key] - b[key]) < 0.001, key + ' continua ativo');
}

try {
  if (!itch) await server.listen();
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--mute-audio', '--force_low_power_gpu'] });
  for (const touch of [true, false]) {
    const page = await browser.newPage({ isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 3 : 1,
      viewport: touch ? portrait : { width: 1024, height: 768 } });
    await play(page, touch);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
