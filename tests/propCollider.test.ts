import { describe, it, expect, beforeAll } from 'vitest';
import { NullEngine, Vector3 } from '@babylonjs/core';
import { Game } from '../src/game';

// Regressao: colisores de props precisam parar a camera em direcoes cardeais.
// Bug corrigido em duas frentes:
// 1. colisores invisiveis nao tinham worldMatrixFromCache atualizado
//    (computeWorldMatrix) -> colisao testava na origem e o prop "sumia";
// 2. colisores pequenos (<2x raio da ellipsoid) falhavam no algoritmo de
//    colisao -> aumentados para dimensoes seguras.
// Limitacao conhecida: em diagonais rasas contra caixas, o algoritmo de
// slide do Babylon pode desviar a camera (comportamento esperado de slide).

function makeCanvas(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 800; cv.height = 600;
  return cv;
}
function installDom(): void {
  for (const id of ['menu', 'hud', 'fps']) {
    const el = document.createElement('div');
    el.id = id;
    const play = document.createElement('div');
    play.className = 'play';
    const hint = document.createElement('div');
    hint.className = 'hint';
    el.append(play, hint);
    document.body.appendChild(el);
  }
  document.body.appendChild(makeCanvas());
}
async function bootGame(): Promise<Game> {
  const engine = new NullEngine({ renderWidth: 800, renderHeight: 600, textureSize: 512 });
  const game = new Game(document.querySelector('canvas')!, false, engine);
  await game.init();
  return game;
}

interface CamLike {
  position: Vector3;
  _collideWithWorld: (d: Vector3) => void;
}

describe('colisores de props (regressao)', () => {
  let game: Game;
  let cam: CamLike;

  beforeAll(() => installDom());
  beforeAll(async () => {
    game = await bootGame();
    cam = game.scene.activeCamera as unknown as CamLike;
  });

  it('existem colisores de prop fora da origem com cache correto', () => {
    const cols = game.scene.meshes.filter(m => m.name.startsWith('propCol'));
    expect(cols.length).toBeGreaterThanOrEqual(6);
    for (const c of cols) {
      expect(c.checkCollisions).toBe(true);
      c.computeWorldMatrix(true);
      const center = c.getBoundingInfo().boundingBox.centerWorld;
      const isAtOrigin = Math.abs(center.x) < 0.01 && Math.abs(center.z) < 0.01;
      expect(isAtOrigin, `colisor ${c.name} na origem?`).toBe(false);
    }
  });

  it('camera para contra a cama em direcao cardeal (-z)', () => {
    // cama em x=3.2 z=28.2 (z 27.13..29.27); camera em z=30.5 livre
    cam.position.set(3.2, 1.62, 30.5);
    for (let i = 0; i < 100; i++) cam._collideWithWorld(new Vector3(0, 0, -0.05));
    // deve parar antes de z=27.5 (face da cama + ellipsoid)
    expect(cam.position.z).toBeGreaterThan(28.5);
  });

  it('camera para contra a cama em direcao cardeal (+x)', () => {
    // cama em x=3.2 (x 2.67..3.73); camera em x=5.2 livre, empurra -x
    cam.position.set(5.2, 1.62, 28.2);
    for (let i = 0; i < 100; i++) cam._collideWithWorld(new Vector3(-0.05, 0, 0));
    // deve parar antes de x=2.6 (face da cama + ellipsoid)
    expect(cam.position.x).toBeGreaterThan(3.0);
  });

  it('camera para contra a cadeira em direcao cardeal (-z)', () => {
    // cadeira em x=7.6 z=33.4; camera em z=35 livre
    cam.position.set(7.6, 1.62, 35);
    for (let i = 0; i < 100; i++) cam._collideWithWorld(new Vector3(0, 0, -0.05));
    // colisor da cadeira agora ~0.9 de profundidade: z 32.95..33.85 + ellipsoid
    expect(cam.position.z).toBeGreaterThan(33.5);
  });

  it('camera para contra a cadeira de rodas em direcao cardeal (-z)', () => {
    // cadeira de rodas em x=-3.2 z=10.2; camera em z=12 livre
    cam.position.set(-3.2, 1.62, 12);
    for (let i = 0; i < 100; i++) cam._collideWithWorld(new Vector3(0, 0, -0.05));
    expect(cam.position.z).toBeGreaterThan(10.5);
  });

  it('camera ainda colide com parede do corredor (regressao)', () => {
    cam.position.set(0, 1.62, 10);
    for (let i = 0; i < 30; i++) cam._collideWithWorld(new Vector3(0.1, 0, 0));
    expect(cam.position.x).toBeLessThan(1.35);
  });
});