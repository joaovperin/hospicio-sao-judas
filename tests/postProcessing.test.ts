import { expect, it } from 'vitest';
import { FreeCamera, FxaaPostProcess, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { createWebGpuPipeline } from '../src/postProcessing';

it('reutiliza só o alvo do bloom já consumido e restaura o FXAA para fundo transparente', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new FreeCamera('camera', Vector3.Zero(), scene);
  try {
    for (const alpha of [1, 0, 1]) {
      scene.clearColor.a = alpha;
      const pipeline = createWebGpuPipeline(camera);
      const chain = camera._postProcesses.filter(p => p !== null);
      expect(chain.map(p => p.name)).toEqual(['highlights', 'bloomX', 'bloomY', 'grade', 'fringe', 'fxaa']);
      const targets = chain.map(p => p.activate(camera));
      expect(targets[3]).toBe(targets[1]);
      expect(new Set(targets).size).toBe(5);
      expect(chain[5] instanceof FxaaPostProcess).toBe(alpha !== 1);
      pipeline.dispose();
      expect(camera._postProcesses.filter(Boolean)).toHaveLength(0);
      expect(scene.imageProcessingConfiguration.applyByPostProcess).toBe(false);
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
