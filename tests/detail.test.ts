import { expect, it } from 'vitest';
import { Mesh, MeshBuilder, NullEngine, Scene, StandardMaterial, VertexBuffer } from '@babylonjs/core';
import { NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { isClosedSolid, bakeIndices } from '../tools/lod.mjs';
import { prepareDistantMeshes, registerDetail } from '../src/detail';
import { readFile } from 'node:fs/promises';

it('descarta faces internas só para sólidos fechados e orientados para fora', async () => {
  await MeshoptSimplifier.ready;
  const vertices = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const tetrahedron = new Uint32Array([0, 2, 1, 0, 1, 3, 4, 3, 2, 1, 2, 3]);
  expect(isClosedSolid(vertices, tetrahedron)).toBe(true);
  expect(isClosedSolid(vertices, tetrahedron.slice(3))).toBe(false);
  expect(isClosedSolid(vertices, tetrahedron.reverse())).toBe(false);
});

it('compartilha os níveis de detalhe entre cópias sem alterar a geometria próxima', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const bytes = new Uint8Array(await readFile('assets/models/hospital_bed.glb'));
    const data = new Uint8Array(await bakeIndices(bytes)).buffer;
    const doc = await new NodeIO().readBinary(bytes);
    const primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0];
    const source = new Mesh('original', scene);
    source.setVerticesData(VertexBuffer.PositionKind, primitive.getAttribute('POSITION')!.getArray()! as Float32Array);
    source.setIndices(new Uint32Array(primitive.getIndices()!.getArray()!));
    source.material = new StandardMaterial('original', scene);
    source.receiveShadows = true;
    const copy = source.clone('cópia');
    const small = MeshBuilder.CreateBox('caixa', {}, scene);
    const original = source.getTotalIndices();
    await registerDetail(source.geometry!, new Uint8Array([1]), data);
    prepareDistantMeshes([source]);
    expect(source.hasLODLevels).toBe(false);
    await registerDetail(source.geometry!, bytes, data);
    prepareDistantMeshes([source, copy, small]);

    expect(small.hasLODLevels).toBe(false);
    expect(source.getTotalIndices()).toBe(original);
    const levels = source.getLODLevels();
    expect(levels).toHaveLength(2);
    for (const [index, level] of levels.entries()) {
      const reduced = level.mesh!;
      expect(reduced.getTotalIndices()).toBeLessThan(original);
      expect(reduced.material).toBe(source.material);
      expect(reduced.receiveShadows).toBe(true);
      expect(reduced.getVertexBuffer(VertexBuffer.PositionKind)).toBe(source.getVertexBuffer(VertexBuffer.PositionKind));
      expect(reduced.geometry).toBe(copy.getLODLevels()[index].mesh!.geometry);
      expect(reduced).not.toBe(copy.getLODLevels()[index].mesh);
    }
    expect(levels[0].distanceOrScreenCoverage).toBeLessThan(levels[1].distanceOrScreenCoverage);
    expect(levels[0].mesh!.getTotalIndices()).toBeLessThan(levels[1].mesh!.getTotalIndices());
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
