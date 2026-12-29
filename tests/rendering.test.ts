import { it, expect } from 'vitest';
import { Color3, FreeCamera, HemisphericLight, MeshBuilder, NullEngine, PBRMaterial, Scene,
  ShadowGenerator, SpotLight, Texture, Vector3 } from '@babylonjs/core';
import { bakeAmbient, cacheFlashlightShadows, canBakeDielectric } from '../src/rendering';
import { adapterLabel } from '../src/gpu';

it('pré-calcula a difusa da face em coordenadas de mundo', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const hemi = new HemisphericLight('hemi', Vector3.Up(), scene);
    hemi.diffuse = Color3.Red();
    hemi.groundColor = Color3.Blue();
    hemi.intensity = 0.5;
    const surface = MeshBuilder.CreateGround('piso', {}, scene);
    for (const [angle, red, blue] of [[0, 0.5, 0], [Math.PI / 2, 0.25, 0.25], [Math.PI, 0, 0.5]]) {
      surface.rotation.z = angle;
      const result = bakeAmbient(surface, hemi);
      expect(result[0]).toBeCloseTo(red, 6);
      expect(result[2]).toBeCloseTo(blue, 6);
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('mostra somente os campos do adaptador que o navegador informou', () => {
  expect(adapterLabel({ vendor: 'AMD', renderer: 'unknown renderer' })).toBe('AMD');
  expect(adapterLabel({ vendor: 'unknown vendor', renderer: 'unknown renderer' })).toContain('não identificado');
});

it('reserva o cálculo escalar para dielétricos neutros sem perturbação da normal', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const mat = new PBRMaterial('parede', scene);
    mat.metallic = 0;
    expect(canBakeDielectric(mat)).toBe(true);
    mat.brdf.useSmithVisibilityHeightCorrelated = false;
    expect(canBakeDielectric(mat)).toBe(false);
    mat.brdf.useSmithVisibilityHeightCorrelated = true;
    mat.metallic = 0.5;
    expect(canBakeDielectric(mat)).toBe(false);
    mat.metallic = 0;
    mat.metallicReflectanceColor = Color3.Red();
    expect(canBakeDielectric(mat)).toBe(false);
    mat.metallicReflectanceColor = Color3.White();
    mat.enableSpecularAntiAliasing = true;
    expect(canBakeDielectric(mat)).toBe(false);
    mat.enableSpecularAntiAliasing = false;
    mat.bumpTexture = new Texture(null, scene);
    expect(canBakeDielectric(mat)).toBe(false);
    mat.bumpTexture = null;
    expect(canBakeDielectric(mat)).toBe(true);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('reusa sombras somente com a câmera e os objetos estáticos', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const camera = new FreeCamera('jogador', Vector3.Zero(), scene);
    const light = new SpotLight('lanterna', Vector3.Zero(), Vector3.Forward(), 1, 12, scene);
    light.parent = camera;
    const shadows = new ShadowGenerator(64, light);
    const box = MeshBuilder.CreateBox('caixa', {}, scene);
    box.freezeWorldMatrix();
    shadows.addShadowCaster(box);
    const map = shadows.getShadowMap()!;
    cacheFlashlightShadows(shadows, camera);
    const dirty = () => {
      scene.onBeforeRenderTargetsRenderObservable.notifyObservers(scene);
      return map._shouldRender();
    };
    expect(dirty()).toBe(true);
    expect(dirty()).toBe(false);
    camera.rotation.y = 0.01;
    expect(dirty()).toBe(true);
    camera.position.x++;
    expect(dirty()).toBe(true);
    expect(dirty()).toBe(false);
    camera.fov *= 0.9;
    expect(dirty()).toBe(true);
    expect(dirty()).toBe(false);
    box.unfreezeWorldMatrix();
    expect(dirty()).toBe(true);
    expect(dirty()).toBe(true);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
