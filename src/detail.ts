import { Geometry, Mesh, type MeshLODLevel, PBRMaterial, VertexBuffer } from '@babylonjs/core';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

// Tamanho da esfera projetada em pixels, fração de triângulos desejada
// e erro relativo máximo, preservando as costuras de UV.
const levels = [
  { diameter: 480, fraction: 0.2, error: 0.003 },
  { diameter: 180, fraction: 0.05, error: 0.008 },
];

/** Mesmo os GLBs pequenos têm cerca de 40 mil triângulos. Compartilhar
 * atributos com a malha original e gerar apenas índices por geometria
 * e nível. O Babylon usa o mesmo nível no mapa de sombras. */
export async function prepareDistantMeshes(meshes: readonly Mesh[]): Promise<void> {
  if (!meshes.length || !MeshoptSimplifier.supported) return;
  await MeshoptSimplifier.ready;
  const engine = meshes[0].getEngine();
  const cache = new Map<Geometry, (Geometry | null)[]>();
  const thresholds = new Map<MeshLODLevel, number>();
  const coverage = (diameter: number) => {
    const pixels = engine.getRenderWidth(true) * engine.getRenderHeight(true);
    // Em janelas pequenas, manter o modelo original se ocupar boa parte da tela.
    return Math.PI * (diameter / 2) ** 2 / Math.max(pixels, 960 * 540);
  };
  for (const mesh of meshes) {
    const source = mesh.geometry;
    if (!source || mesh.getTotalIndices() < 30000 || mesh.subMeshes.length !== 1 ||
        mesh.skeleton || mesh.morphTargetManager || mesh.hasLODLevels) continue;
    let reduced = cache.get(source);
    if (reduced === undefined) {
      const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
      const indices = mesh.getIndices();
      if (!positions || !indices) continue;
      const vertices = new Float32Array(positions);
      const triangles = new Uint32Array(indices);
      const material = mesh.material;
      if (material instanceof PBRMaterial && !material.backFaceCulling &&
          material.transparencyMode === PBRMaterial.PBRMATERIAL_OPAQUE &&
          !mesh.getScene().meshes.some(other => other.material === material &&
            (!(other instanceof Mesh) || other.geometry !== source)) &&
          isClosedSolid(vertices, triangles)) {
        material.backFaceCulling = true;
        material.twoSidedLighting = false;
      }
      reduced = levels.map(level => simplify(mesh, vertices, triangles, level));
      cache.set(source, reduced);
      // Ceder o controle para a barra de progresso durante a preparação.
      if (cache.size % 2 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    reduced.forEach((geometry, i) => {
      if (!geometry) return;
      const lod = new Mesh(mesh.name + '_lod' + (i + 1), mesh.getScene());
      geometry.applyToMesh(lod);
      lod.material = mesh.material;
      lod.receiveShadows = mesh.receiveShadows;
      lod.sideOrientation = mesh.sideOrientation;
      mesh.useLODScreenCoverage = true;
      const diameter = levels[i].diameter;
      mesh.addLODLevel(coverage(diameter), lod);
      thresholds.set(mesh.getLODLevels().find(level => level.mesh === lod)!, diameter);
    });
  }
  if (thresholds.size) {
    const observer = engine.onResizeObservable.add(() => {
      for (const [level, diameter] of thresholds) level.distanceOrScreenCoverage = coverage(diameter);
    });
    meshes[0].getScene().onDisposeObservable.addOnce(() => observer.remove());
  }
}

// As exportações do Trellis usam doubleSided até em sólidos fechados.
// Soldar apenas para a análise, sem mexer em normais ou UVs do modelo.
// Cada aresta precisa de uma correspondente no sentido inverso e o
// volume orientado deve ser positivo (ordem de vértices do glTF).
export function isClosedSolid(vertices: Float32Array, indices: Uint32Array): boolean {
  const remap = MeshoptSimplifier.generatePositionRemap(vertices, 3);
  const balance = new Map<number, number>();
  function edge(a: number, b: number) {
    if (a === b) return;
    const key = Math.min(a, b) * remap.length + Math.max(a, b);
    const count = (balance.get(key) ?? 0) + (a < b ? 1 : -1);
    if (count) balance.set(key, count);
    else balance.delete(key);
  }
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = remap[indices[i]], b = remap[indices[i + 1]], c = remap[indices[i + 2]];
    edge(a, b);
    edge(b, c);
    edge(c, a);
    const x = a * 3, y = b * 3, z = c * 3;
    volume += vertices[x] * (vertices[y + 1] * vertices[z + 2] - vertices[y + 2] * vertices[z + 1])
            + vertices[x + 1] * (vertices[y + 2] * vertices[z] - vertices[y] * vertices[z + 2])
            + vertices[x + 2] * (vertices[y] * vertices[z + 1] - vertices[y + 1] * vertices[z]);
  }
  return balance.size === 0 && volume > 0;
}

function simplify(mesh: Mesh, positions: Float32Array, indices: Uint32Array, level: typeof levels[number]): Geometry | null {
  const [far] = MeshoptSimplifier.simplify(
    indices, positions, 3,
    Math.floor(indices.length * level.fraction / 3) * 3, level.error, ['Prune'],
  );
  if (far.length >= indices.length * 0.9) return null;
  const result = new Geometry(Geometry.RandomId(), mesh.getScene());
  for (const kind of mesh.getVerticesDataKinds()) {
    result.setVerticesBuffer(mesh.getVertexBuffer(kind)!, mesh.getTotalVertices());
  }
  result.setIndices(far, mesh.getTotalVertices());
  return result;
}
