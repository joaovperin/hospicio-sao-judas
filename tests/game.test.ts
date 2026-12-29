import { describe, it, expect, beforeAll, vi } from 'vitest';
import { NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { behindWall } from '../src/world';
import { Game } from '../src/game';

// ---------------------------------------------------------------------------
// Testes de integracao: constroem o jogo inteiro com NullEngine (sem GPU),
// validando cenario, iluminacao, camera, colisao, lanterna, pos-processamento
// e o loop de update (piscar, pulsar, FPS).
// ---------------------------------------------------------------------------

function makeCanvas(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 800;
  cv.height = 600;
  return cv;
}

function installDom(): void {
  // elementos de UI que o jogo espera no DOM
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
  const canvas = makeCanvas();
  document.body.appendChild(canvas);
}

async function bootGame(): Promise<Game> {
  const engine = new NullEngine({ renderWidth: 800, renderHeight: 600, textureSize: 512 });
  const game = new Game(document.querySelector('canvas')!, false, engine);
  await game.init();
  return game;
}

describe('Game (NullEngine)', () => {
  let game: Game;

  beforeAll(() => {
    installDom();
  });

  beforeAll(async () => {
    game = await bootGame();
  });

  it('inicializa sem lancar erro e cria a cena', () => {
    expect(game.scene).toBeInstanceOf(Scene);
    expect(game.scene.activeCamera).toBeTruthy();
  });

  it('tem camera em primeira pessoa na posicao de spawn', () => {
    const cam = game.scene.activeCamera!;
    expect(cam.position.x).toBeCloseTo(0, 1);
    expect(cam.position.y).toBeCloseTo(1.62, 1);
    expect(cam.position.z).toBeGreaterThan(0);
    expect(cam.position.z).toBeLessThan(5);
  });

  it('construiu o cenario: meshes, colididores e casters', () => {
    const meshes = game.scene.meshes;
    expect(meshes.length).toBeGreaterThan(80); // paredes, portas, props...
    // paredes do corredor com colisao habilitada
    const colliders = meshes.filter(m => m.checkCollisions);
    expect(colliders.length).toBeGreaterThan(10);
    // paredes do corredor existem (wallW/wallE)
    expect(meshes.some(m => m.name.startsWith('wallW'))).toBe(true);
    expect(meshes.some(m => m.name.startsWith('wallE'))).toBe(true);
    // sala de necropsia e quarto do hospicio
    expect(meshes.some(m => m.name.startsWith('drawerBody'))).toBe(true);   // gavetas frias
    expect(meshes.some(m => m.name.startsWith('bodySheet'))).toBe(true);    // mesa de autofia
    expect(meshes.some(m => m.name.startsWith('bedFrame'))).toBe(true);     // camas
    expect(meshes.some(m => m.name.startsWith('straps'))).toBe(true);       // tiras de contencao
    expect(meshes.some(m => m.name.startsWith('wcFrame'))).toBe(true);      // cadeira de rodas
    expect(meshes.some(m => m.name.startsWith('papers'))).toBe(true);       // papeis
  });

  it('tem iluminacao: hemisferica + lanterna + luzes gerenciadas por culling', () => {
    const lights = game.scene.lights;
    expect(lights.some(l => l.name === 'hemi')).toBe(true);
    expect(lights.some(l => l.name === 'flashlight')).toBe(true);
    const points = lights.filter(l => l.name.startsWith('fixL') || l.name.startsWith('em'));
    expect(points.length).toBeGreaterThan(10); // cena rica...
    // ...mas o LightDirector mantem poucas habilitadas (limite do shader PBR)
    const enabled = lights.filter(l => l.isEnabled() && l.name !== 'flashlight');
    expect(enabled.length).toBeLessThanOrEqual(5);
  });

  it('alterna o limite no próprio motor sem instalar um segundo loop', () => {
    const button = document.getElementById('fpsToggle')!;
    for (let i = 0; i < 3; i++) {
      button.click();
      expect(game.engine.maxFPS).toBeUndefined();
      button.click();
      expect(game.engine.maxFPS).toBe(120);
      button.click();
      expect(game.engine.maxFPS).toBe(60);
    }
  });

  it('mantém a escala do 3D independente do limite de FPS e nunca amplia uma janela menor', () => {
    const canvas = document.querySelector('canvas')!;
    const button = document.getElementById('resolutionToggle')!;
    // NullEngine.getHardwareScalingLevel() é constante.
    const scaling = vi.spyOn(game.engine, 'setHardwareScalingLevel');
    Object.defineProperty(canvas, 'clientHeight', { value: 1080, configurable: true });
    for (const scale of [1.2, 1.5, 2, 1]) {
      button.click();
      expect(scaling).toHaveBeenLastCalledWith(scale);
    }
    Reflect.deleteProperty(canvas, 'clientHeight');
    for (let i = 0; i < 4; i++) {
      button.click();
      expect(scaling).toHaveBeenLastCalledWith(1);
    }
    scaling.mockRestore();
  });

  it('lanterna e spot light presa a camera com sombra', () => {
    const fl = game.scene.lights.find(l => l.name === 'flashlight')!;
    expect(fl.getClassName()).toBe('SpotLight');
    expect(fl.parent).toBe(game.scene.activeCamera);
    const shadowMaps = game.scene.lights
      .filter(l => l.getShadowGenerator())
      .map(l => l.getShadowGenerator()!.getShadowMap()!.renderList.length);
    expect(Math.max(...shadowMaps)).toBeGreaterThan(10); // casters na lanterna
  });

  it('pos-processamento: ACES sempre; pipeline (bloom/grain/...) ligavel via toggle', () => {
    const ipc = game.scene.imageProcessingConfiguration;
    // ACES tone mapping e de cena, sempre ligado ( independe do pipeline )
    expect(ipc.toneMappingEnabled).toBe(true);
    expect(ipc.toneMappingType).toBe(1); // ACES
    // em WebGL2/NullEngine o pipeline comeca DESLIGADO (evita tela preta no
    // Firefox); ligamos via togglePipeline e verificamos os post processes
    const g = game as unknown as { togglePipeline: () => void; pipelineEnabled: boolean };
    if (!g.pipelineEnabled) g.togglePipeline();
    const cam = game.scene.activeCamera!;
    expect(cam._postProcesses.length).toBeGreaterThan(3); // bloom, grain, chromatic, fxaa...
  });

  it('tem particulas de poeira e gotejamento', () => {
    const ps = game.scene.particleSystems;
    expect(ps.some(p => p.name === 'dust')).toBe(true);
    expect(ps.some(p => p.name === 'drips')).toBe(true);
  });

  it('update() roda um quadro sem erro (flicker, pulso, fps, movimento)', () => {
    // acessa o update privado via tipo structurally
    const g = game as unknown as { update: () => void; keys: Set<string>; clock: number };
    // NullEngine retorna dt=0; injetamos um dt falso para o tempo avancar
    const origDt = game.engine.getDeltaTime.bind(game.engine);
    game.engine.getDeltaTime = () => 16.6;
    try {
      expect(() => g.update()).not.toThrow();
      expect(g.clock).toBeGreaterThan(0);
    } finally {
      game.engine.getDeltaTime = origDt;
    }

    // tecla W movimenta a camera adiante: cameraDirection so e consumido
    // no render pelo sistema de colisoes; simulamos aqui com _collideWithWorld.
    const cam = game.scene.activeCamera as unknown as {
      position: Vector3;
      cameraDirection: Vector3;
      _collideWithWorld: (d: Vector3) => void;
    };
    // camera aponta para +z; anda alguns metros
    const z0 = cam.position.z;
    const fwd = new Vector3(0, 0, 1);
    cam._collideWithWorld(fwd.scale(2));
    expect(cam.position.z).toBeGreaterThan(z0);
  });

  it('dois Games independentes (simula retry de fallback sem corromper estado)', async () => {
    const g1 = await bootGame();
    const g2 = await bootGame();
    expect(g1.scene).toBeTruthy();
    expect(g2.scene).toBeTruthy();
    expect(g1.scene).not.toBe(g2.scene);
    expect(g1.engine).not.toBe(g2.engine);
  });

  it('LightDirector integrado: luzes do mundo seguem a camera', () => {
    const g = game as unknown as { update: () => void };
    const cam = game.scene.activeCamera as unknown as { position: Vector3 };
    const origDt = game.engine.getDeltaTime.bind(game.engine);
    game.engine.getDeltaTime = () => 16.6;
    try {
      // no spawn (corredor, z~1.5): a luminaria fixL0 (z=3) deve acender
      // apos alguns frames de update
      cam.position.set(0, 1.62, 1.5);
      for (let i = 0; i < 60; i++) g.update();
      const near = game.scene.lights.find(l => l.name === 'fixL0')!;
      expect(near.isEnabled()).toBe(true);
      expect(near.intensity).toBeGreaterThan(0.5);

      // bem longe (z=42): a mesma luz deve desligar
      cam.position.set(0, 1.62, 42);
      for (let i = 0; i < 120; i++) g.update();
      expect(near.intensity).toBeLessThan(0.05);
    } finally {
      game.engine.getDeltaTime = origDt;
    }
  });

  it('colisoes: camera nao atravessa parede do corredor', () => {
    const cam = game.scene.activeCamera as unknown as {
      position: Vector3;
      _collideWithWorld: (d: Vector3) => void;
    };
    cam.position.set(0, 1.62, 10);
    // empurra 3m para a direita contra a parede leste (x=1.7)
    for (let i = 0; i < 30; i++) {
      cam._collideWithWorld(new Vector3(0.1, 0, 0));
    }
    // ellipsoid 0.35 + parede em x~1.6: nunca deve passar de ~1.3
    expect(cam.position.x).toBeLessThan(1.35);
    expect(cam.position.x).toBeGreaterThan(-1);
  });
});
describe('visibilidade pelas portas', () => {
  it('descarta somente caixas totalmente ocultas e preserva a visão nos dois sentidos', () => {
    const west = [new Vector3(-8, 0, 13), new Vector3(-6, 2, 15)] as const;
    const east = [new Vector3(6, 0, 31), new Vector3(9, 2, 34)] as const;
    const spawn = new Vector3(0, 1.62, 1.5);
    expect(behindWall(spawn, ...west)).toBe(true);
    expect(behindWall(spawn, ...east)).toBe(true);
    expect(behindWall(spawn, new Vector3(6, -0.15, 29), new Vector3(7, 1, 31))).toBe(true);
    expect(behindWall(new Vector3(0, 1.62, 14), ...west)).toBe(false);
    expect(behindWall(new Vector3(0, 1.62, 32), ...east)).toBe(false);
    expect(behindWall(new Vector3(-1.7, 1.62, 14), ...west)).toBe(false);
    expect(behindWall(new Vector3(-7, 1.62, 14), new Vector3(0, 0, 13), new Vector3(1, 2, 15))).toBe(false);
  });
});
