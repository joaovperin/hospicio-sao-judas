import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PlayerControls } from '../src/controls';

const canvas = document.createElement('canvas');
const menu = document.createElement('div');
const pause = vi.fn();
const toggleFlashlight = vi.fn();
const getGamepads = vi.fn<() => (Gamepad | null)[]>();
let controls: PlayerControls;

function pad(axes: number[], mapping: GamepadMappingType = 'standard'): Gamepad {
  return { connected: true, mapping, axes } as Gamepad;
}

function touch(type: string, pointerId: number, clientX = 0, clientY = 0) {
  canvas.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId, clientX, clientY }));
}

beforeEach(() => {
  vi.stubGlobal('innerWidth', 800);
  vi.stubGlobal('innerHeight', 400);
  vi.stubGlobal('navigator', { getGamepads: getGamepads.mockReset().mockReturnValue([]) });
  menu.className = 'hidden';
  document.body.innerHTML = '<div id="moveStick"><div id="moveThumb"></div></div><button id="touchFlashlight"></button>';
  controls = new PlayerControls(canvas, menu, pause.mockReset(), toggleFlashlight.mockReset());
});

afterEach(() => {
  controls.dispose();
  document.body.replaceChildren();
  document.body.classList.remove('touch');
  vi.unstubAllGlobals();
});

it('aplica zona morta radial, intensidade proporcional e limite na diagonal', () => {
  const axes = [0.1, -0.1, 0.1, 0.1];
  getGamepads.mockReturnValue([null, pad([1, 1, 1, 1], ''), pad(axes)]);
  controls.sample(1 / 60);
  expect([controls.moveX, controls.moveY, controls.yaw, controls.pitch]).toEqual([0, 0, 0, 0]);
  axes[1] = 0;
  axes[0] = 0.58;
  controls.sample(1 / 60);
  expect(controls.moveX).toBeCloseTo(0.5);
  axes[0] = axes[1] = 1;
  controls.sample(1 / 60);
  expect(controls.moveX).toBeCloseTo(Math.SQRT1_2);
  expect(controls.moveY).toBeCloseTo(Math.SQRT1_2);
});

it('trata conexão em jogo, velocidade de giro, eixo Y normal e desconexão', () => {
  controls.sample(1 / 60);
  const xbox = pad([0, -1, 0.8, -0.6]);
  getGamepads.mockReturnValue([xbox]);
  window.dispatchEvent(new Event('gamepadconnected'));
  controls.sample(1 / 60);
  expect(controls.moveY).toBe(-1);
  const { pitch, yaw } = controls;
  expect(yaw).toBeGreaterThan(0);
  expect(pitch).toBeLessThan(0);
  controls.sample(1 / 120);
  expect(controls.yaw).toBeCloseTo(yaw / 2, 8);
  expect(controls.pitch).toBeCloseTo(pitch / 2, 8);
  getGamepads.mockReturnValue([null]);
  controls.sample(1 / 60);
  expect([controls.moveY, controls.yaw, controls.pitch]).toEqual([0, 0, 0]);
});

it('mantém toque disponível quando o navegador bloqueia a API do controle', () => {
  getGamepads.mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });
  touch('pointerdown', 1, 150, 200);
  touch('pointermove', 1, 150, 100);
  controls.sample(1 / 60);
  controls.sample(1 / 60);
  expect(controls.moveY).toBe(-1);
  expect(getGamepads).toHaveBeenCalledTimes(1);
});

it('corre enquanto L3 está pressionado e alterna a lanterna só na borda de pressionamento de B', () => {
  const buttons = Array.from({ length: 12 }, () => ({ pressed: false }));
  getGamepads.mockReturnValue([Object.assign(pad([0, -1, 0, 0]), { buttons })]);
  buttons[10].pressed = buttons[1].pressed = true;
  controls.sample(1 / 60);
  controls.sample(1 / 60);
  expect(controls.sprint).toBe(true);
  expect(toggleFlashlight).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event('blur'));
  controls.sample(1 / 60);
  expect(controls.sprint).toBe(false);
  window.dispatchEvent(new Event('focus'));
  buttons[10].pressed = false;
  controls.sample(1 / 60);
  expect(controls.sprint).toBe(false);
  expect(toggleFlashlight).toHaveBeenCalledOnce();
  buttons[1].pressed = false;
  controls.sample(1 / 60);
  buttons[1].pressed = buttons[10].pressed = true;
  controls.sample(1 / 60);
  expect(toggleFlashlight).toHaveBeenCalledTimes(2);
  getGamepads.mockReturnValue([null]);
  controls.sample(1 / 60);
  expect(controls.sprint).toBe(false);
});

it('usa L3 do controle ativo mesmo com outro conectado e deixa R3 livre', () => {
  const buttons = Array.from({ length: 12 }, () => ({ pressed: false, value: 0 }));
  const active = Object.assign(pad([0, -1, 0, 0]), { buttons });
  getGamepads.mockReturnValue([pad([0, 0, 0, 0]), null, active]);
  buttons[11].pressed = true;
  controls.sample(1 / 60);
  expect(controls.moveY).toBe(-1);
  expect(controls.sprint).toBe(false);
  buttons[10].value = 1;
  controls.sample(1 / 60);
  expect(controls.sprint).toBe(true);
  buttons[10].value = 0;
  controls.sample(1 / 60);
  expect(controls.sprint).toBe(false);
});

it('acende o aro na borda, tolera pequenos recuos e para ao soltar ou cancelar', () => {
  const ring = document.getElementById('moveStick')!;
  const check = (distance: number, sprint: boolean) => {
    touch('pointermove', 1, 120, 200 - distance);
    controls.sample(1 / 60);
    expect(controls.sprint).toBe(sprint);
    expect(ring.classList.contains('sprinting')).toBe(sprint);
  };
  touch('pointerdown', 1, 120, 200);
  check(45, false);
  check(50, true);
  check(45, true);
  check(40, false);
  check(55, true);
  touch('pointercancel', 1);
  check(55, false);
});

it('suspende a leitura do Xbox em segundo plano e retoma com o foco', () => {
  getGamepads.mockReturnValue([pad([0, -1, 1, 0])]);
  window.dispatchEvent(new Event('blur'));
  controls.sample(1 / 60);
  expect([controls.moveY, controls.yaw]).toEqual([0, 0]);
  expect(getGamepads).not.toHaveBeenCalled();
  window.dispatchEvent(new Event('focus'));
  controls.sample(1 / 60);
  expect(controls.moveY).toBe(-1);
  expect(controls.yaw).toBeGreaterThan(0);
});

it('separa polegares ao cruzar o centro, ignora terceiro dedo e consome o arrasto uma vez', () => {
  touch('pointerdown', 1, 340, 280);
  touch('pointerdown', 2, 450, 220);
  touch('pointerdown', 3, 700, 230);
  touch('pointermove', 1, 405, 280);
  touch('pointermove', 2, 390, 200);
  touch('pointermove', 3, 760, 120);
  touch('pointerup', 2);
  controls.sample(1 / 60);
  expect(controls.moveX).toBe(1);
  expect(controls.yaw).toBeCloseTo(-60 * Math.PI / 400);
  expect(controls.pitch).toBeCloseTo(-20 * Math.PI / 400);
  controls.sample(1 / 120);
  expect([controls.moveX, controls.yaw, controls.pitch]).toEqual([1, 0, 0]);
  touch('pointercancel', 1);
  controls.sample(1 / 60);
  expect(controls.moveX).toBe(0);
  expect(document.getElementById('moveThumb')?.style.transform).toBe('');
});

it('limpa o gesto ao perder captura e ao girar para retrato', () => {
  touch('pointerdown', 1, 100, 280);
  touch('lostpointercapture', 1);
  touch('pointermove', 1, 100, 170);
  controls.sample(1 / 60);
  expect(controls.moveY).toBe(0);
  touch('pointerdown', 2, 500, 280);
  touch('pointermove', 2, 500, 170);
  vi.stubGlobal('innerWidth', 300);
  window.dispatchEvent(new Event('resize'));
  controls.sample(1 / 60);
  expect(controls.pitch).toBe(0);
  expect(pause).toHaveBeenCalledOnce();
  expect(controls.portrait).toBe(true);
});
