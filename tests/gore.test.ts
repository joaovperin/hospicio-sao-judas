import { describe, it, expect, vi } from 'vitest';
import { NullEngine, Scene, TransformNode } from '@babylonjs/core';
import {
  placeGore, nextGoreLevel, loadGoreLevel,
} from '../src/gore';
import { buildWorld } from '../src/world';

// ---------------------------------------------------------------------------
// Testes do sistema de gore (NullEngine): cada nivel cria a quantidade
// esperada de itens (depois do merge por material: 1 mesh por grupo de
// material), sem manifest nada quebra (so decals procedurais), e nenhum
// item de gore vira colisor (jogador passa por cima).
// ---------------------------------------------------------------------------

function makeWorld(): { scene: Scene; world: TransformNode; mats: ReturnType<typeof buildWorld>['mats'] } {
  const engine = new NullEngine({ renderWidth: 400, renderHeight: 300, textureSize: 256 });
  const scene = new Scene(engine);
  const w = buildWorld(scene);
  return { scene, world: w.flickerRoot, mats: w.mats };
}

describe('gore level', () => {
  it('cicla os niveis NO -> SMALL -> MEDIUM -> FULL -> NO', () => {
    expect(nextGoreLevel('NO')).toBe('SMALL');
    expect(nextGoreLevel('SMALL')).toBe('MEDIUM');
    expect(nextGoreLevel('MEDIUM')).toBe('FULL');
    expect(nextGoreLevel('FULL')).toBe('NO');
  });

  it('default sem localStorage e SMALL', () => {
    expect(loadGoreLevel()).toBe('SMALL');
  });

  it.each([
    ['NO', 0, 12],
    ['SMALL', 3, 12],
    ['MEDIUM', 7, 14],
    ['FULL', 10, 25], // inclui vísceras
  ] as const)('%s preserva todos os planos ao mesclar por material', async (level, walls, drops) => {
    const { scene, world, mats } = makeWorld();
    const { decals, meshes } = await placeGore(scene, world, mats, level, null);
    expect(meshes).toHaveLength(0);
    expect(decals).toHaveLength(walls ? 2 : 1);
    const count = (name: string) => (decals.find(m => m.material?.name === name)?.getTotalIndices() ?? 0) / 6;
    expect(count('goreDropMat')).toBe(drops);
    expect(count('goreWallMat')).toBe(walls);
    scene.dispose();
  });

  it('nenhum item de gore tem colisao (jogador nao e bloqueado)', async () => {
    const { scene, world, mats } = makeWorld();
    await placeGore(scene, world, mats, 'FULL' as GoreLevel, null);
    const goreMeshes = scene.meshes.filter(m => m.name.startsWith('gore'));
    expect(goreMeshes.length).toBeGreaterThan(0);
    for (const m of goreMeshes) {
      expect(m.checkCollisions).toBe(false);
    }
    scene.dispose();
  });

  it('mantém o fallback e faz só uma requisição para o mesmo GLB ausente', async () => {
    const { scene, world, mats } = makeWorld();
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const res = await placeGore(scene, world, mats, 'FULL', { gore_arm: 'assets/models/ausente.glb' });
      expect(res.meshes).toHaveLength(0);
      expect(res.decals).toHaveLength(2);
      expect(request).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalled();
      expect(scene.transformNodes.some(n => n.name.endsWith('_glb'))).toBe(false);
    } finally {
      request.mockRestore();
      warn.mockRestore();
      scene.dispose();
    }
  });
});
