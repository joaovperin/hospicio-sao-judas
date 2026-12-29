import { it, expect } from 'vitest';
import { Color3, HemisphericLight, MeshBuilder, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { bakeAmbient } from '../src/rendering';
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
