import { describe, it, expect } from 'vitest';
import { NullEngine, Scene, PointLight, Vector3 } from '@babylonjs/core';
import { LightDirector, lightBudget } from '../src/lightDirector';

// ---------------------------------------------------------------------------
// Testes do LightDirector: culling por distancia, histerese, fade suave,
// prioridade e invariante de shader (nunca mais de maxActive luzes habilitadas
// com intensidade > 0).
// ---------------------------------------------------------------------------

function setup(n: number): { dir: LightDirector; lights: PointLight[] } {
  const scene = new Scene(new NullEngine());
  const lights: PointLight[] = [];
  for (let i = 0; i < n; i++) {
    const l = new PointLight('L' + i, new Vector3(i * 5, 2, 0), scene);
    l.setEnabled(false);
    lights.push(l);
  }
  const dir = new LightDirector(4);
  return { dir, lights };
}

describe('LightDirector', () => {
  it('desliga todas as luzes longe e liga as proximas com fade', () => {
    const { dir, lights } = setup(6);
    for (const l of lights) dir.add(l, 8, 5, 1); // raio 8m

    // camera longe de tudo: nada ativo
    dir.update(new Vector3(100, 0, 0), 1 / 60);
    for (const l of lights) {
      expect(l.intensity).toBe(0);
      expect(l.isEnabled()).toBe(false);
    }

    // camera colada na luz 0: liga com intensidade
    dir.update(new Vector3(0, 0, 0), 1 / 60);
    expect(lights[0].intensity).toBeGreaterThan(0);
  });

  it('fade e suave: intensidade cresce gradualmente ao se aproximar', () => {
    const { dir, lights } = setup(1);
    dir.add(lights[0], 8, 5, 1);

    const cam = new Vector3(20, 0, 0); // comeca fora do raio
    let prev = 0;
    let monotonic = true;
    for (let i = 0; i < 120; i++) {
      cam.x -= 0.2; // aproxima 0.2m por frame
      dir.update(cam, 1 / 60);
      const cur = lights[0].intensity;
      if (cur < prev - 0.001) monotonic = false; // nunca deve cair ao aproximar
      prev = cur;
    }
    expect(monotonic).toBe(true);
    expect(prev).toBeGreaterThan(4); // quase intensidade total ao chegar perto
  });

  it('histerese: luz nao pisca quando a camera fica na borda do raio', () => {
    const { dir, lights } = setup(1);
    dir.add(lights[0], 8, 5, 1);

    // entra no raio (liga)
    dir.update(new Vector3(7, 0, 0), 1 / 60);
    expect(lights[0].isEnabled()).toBe(true);

    // oscila levemente na borda: deve permanecer ligada (histerese)
    for (let i = 0; i < 30; i++) {
      dir.update(new Vector3(i % 2 === 0 ? 7.9 : 8.1, 0, 0), 1 / 60);
      expect(lights[0].isEnabled()).toBe(true);
    }

    // bem longe: desliga (2 frames para o fade zerar dentro da histerese)
    for (let i = 0; i < 90; i++) dir.update(new Vector3(12, 0, 0), 1 / 60);
    expect(lights[0].isEnabled()).toBe(false);
    expect(lights[0].intensity).toBe(0);
  });

  it('nunca habilita mais luzes do que o limite do shader', () => {
    const { dir, lights } = setup(10);
    for (const l of lights) dir.add(l, 8, 5, 1); // todas com raio grande

    // camera no meio: 3-4 luzes dentro do raio, mas limite e 4
    dir.update(new Vector3(12, 0, 0), 1 / 60);
    const enabled = lights.filter(l => l.isEnabled() && l.intensity > 0.01).length;
    expect(enabled).toBeLessThanOrEqual(4);
  });

  it('prioridade: luz de prioridade alta vence a comum no estouro', () => {
    const { dir, lights } = setup(6);
    // 5 comuns raio 8 + 1 emergencia prioridade 2 no mesmo lugar
    for (let i = 0; i < 5; i++) dir.add(lights[i], 8, 5, 1);
    dir.add(lights[5], 8, 4, 2); // prioridade maior

    // camera em cima de todas (todas dentro do raio, limite 4)
    const cam = new Vector3(10, 0, 0);
    for (let i = 0; i < 5; i++) lights[i].position.set(10, 2, 0);
    lights[5].position.set(10, 2, 0);
    dir.update(cam, 1 / 60);

    const strong = lights.filter(l => l.isEnabled() && l.intensity > 0.01);
    expect(strong.length).toBeLessThanOrEqual(4);
    // a de prioridade 2 esta entre as ativas
    expect(lights[5].intensity).toBeGreaterThan(0);
  });

  it('escala de animacao (flicker/pulso) e aplicada via scaleFn', () => {
    const { dir, lights } = setup(1);
    dir.add(lights[0], 8, 5, 1);

    // primeiro satura o fade perto da luz, depois aplica a escala de 50%
    for (let i = 0; i < 120; i++) dir.update(new Vector3(0, 0, 0), 1 / 60, () => 1);
    dir.update(new Vector3(0, 0, 0), 1 / 60, () => 0.5); // flicker em 50%
    expect(lights[0].intensity).toBeCloseTo(2.5, 0);
  });

  it('update repetido nao realoca nem acumula erro (estavel)', () => {
    const { dir, lights } = setup(3);
    for (const l of lights) dir.add(l, 8, 5, 1);
    const cam = new Vector3(0, 0, 0);
    for (let i = 0; i < 600; i++) dir.update(cam, 1 / 60);
    // apos 10s parado, a luz proxima deve estar estavel em ~baseIntensity
    expect(lights[0].intensity).toBeGreaterThan(4.8);
    expect(lights[0].intensity).toBeLessThanOrEqual(5.001);
  });
});
describe('limite de iluminação do dispositivo', () => {
  it('reserva os blocos do shader e limita os slots à sobreposição do cenário', () => {
    const { lights } = setup(10);
    const defs = lights.map(light => ({ light, radius: 50 }));
    expect(lightBudget(12, defs)).toEqual({ points: 6, total: 8 });
    expect(lightBudget(16, defs)).toEqual({ points: 10, total: 12 });
    lights[0].position.z = 200;
    expect(lightBudget(16, defs)).toEqual({ points: 9, total: 11 });
  });

  it('mantém a quantidade de luzes do shader ao cruzar o mapa sem iluminar áreas distantes', () => {
    const { lights } = setup(10);
    const dir = new LightDirector(6, true);
    for (const l of lights) dir.add(l, 8, 5);
    for (let x = -20; x < 65; x++) {
      dir.update(new Vector3(x, 0, 0), 1 / 60);
      expect(lights.filter(l => l.isEnabled())).toHaveLength(6);
      if (x < -10) expect(lights.every(l => l.intensity === 0)).toBe(true);
    }
  });
});
