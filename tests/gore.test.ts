import { describe, it, expect } from 'vitest';
import { NullEngine, Scene, TransformNode } from '@babylonjs/core';
import {
  placeGore, nextGoreLevel, loadGoreLevel,
} from '../src/gore';
import type { GoreLevel } from '../src/gore';
import { buildWorld } from '../src/world';

// ---------------------------------------------------------------------------
// Testes do sistema de gore (NullEngine): cada nivel cria a quantidade
// esperada de itens, sem manifest nada quebra (so decals procedurais), e
// nenhum item de gore vira colisor (jogador passa por cima).
// ---------------------------------------------------------------------------

function makeWorld(): { scene: Scene; world: TransformNode; mats: ReturnType<typeof buildWorld>['mats'] } {
  const engine = new NullEngine({ renderWidth: 400, renderHeight: 300, textureSize: 256 });
  const scene = new Scene(engine);
  const w = buildWorld(scene);
  return { scene, world: w.flickerRoot, mats: w.mats };
}

function countGore(scene: Scene): { meshes: number; decals: number } {
  let meshes = 0, decals = 0;
  for (const m of scene.meshes) {
    if (m.name.startsWith('goreWall')) decals++;
    else if (m.name.startsWith('goreDrop') || m.name === 'goreViscera') decals++;
    else if (m.name.startsWith('gore')) meshes++;
  }
  return { meshes, decals };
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

  it('NO: so gotas de sangue no chao, sem membros', async () => {
    const { scene, world, mats } = makeWorld();
    const res = await placeGore(scene, world, mats, 'NO' as GoreLevel, null);
    // sem manifest: nenhum GLB; so decals de chao (12 gotas em quartos)
    const drops = scene.meshes.filter(m => m.name.startsWith('goreDrop'));
    expect(drops.length).toBe(12); // 6 necropsia + 6 quarto (so 'NO')
    // sem decalhes de parede em NO
    expect(scene.meshes.filter(m => m.name.startsWith('goreWall')).length).toBe(0);
    expect(res.meshes.length).toBe(0); // nenhum membro
    expect(res.root).toBeTruthy();
    scene.dispose();
  });

  it('SMALL: gotas + poucos decalhes de parede', async () => {
    const { scene, world, mats } = makeWorld();
    await placeGore(scene, world, mats, 'SMALL' as GoreLevel, null);
    // paredes: 3 em SMALL (necropsia z=10.5, corredor z=20, quarto z=33)
    expect(scene.meshes.filter(m => m.name.startsWith('goreWall')).length).toBe(3);
    // gotas: so as 'NO' (6+6); medium/full ficam de fora
    expect(scene.meshes.filter(m => m.name.startsWith('goreDrop')).length).toBe(12);
    scene.dispose();
  });

  it('FULL: cria tudo que existe em niveis anteriores', async () => {
    const { scene, world, mats } = makeWorld();
    await placeGore(scene, world, mats, 'FULL' as GoreLevel, null);
    const walls = scene.meshes.filter(m => m.name.startsWith('goreWall')).length;
    const drops = scene.meshes.filter(m => m.name.startsWith('goreDrop')).length;
    expect(walls).toBe(10); // todas
    expect(drops).toBe(24); // 12 quartos + 2 medium + 8 corredor + 1 viscera
    // viscera existe em FULL
    expect(scene.meshes.filter(m => m.name === 'goreViscera').length).toBe(1);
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

  it('placeGore nunca lancava excecao com manifest quebrado', async () => {
    const { scene, world, mats } = makeWorld();
    const res = await placeGore(
      scene, world, mats, 'FULL' as GoreLevel,
      { gore_arm: 'assets/models/nao_existe.glb' }, // arquivo inexistente
    );
    // nao lancou: root existe, sem membros GLB
    expect(res.root).toBeTruthy();
    scene.dispose();
  });
});