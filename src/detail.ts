import { Geometry, Mesh, type MeshLODLevel, PBRMaterial } from '@babylonjs/core';

const diameters = [480, 180];
const baked = new WeakMap<Geometry, { solid: boolean; indices: Uint16Array[] }>();

/** Validar o GLB exato evita usar índices da versão original na versão web. */
export async function registerDetail(source: Geometry, bytes: Uint8Array<ArrayBuffer>, data: ArrayBuffer) {
  if (data.byteLength < 48 || !globalThis.crypto?.subtle) return;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const signature = new Uint8Array(data, 0, 32);
  const [vertices, solid, first, second] = new Uint32Array(data, 32, 4);
  const end = 48 + (first + second) * 2;
  if (!hash.every((v, i) => v === signature[i]) || !vertices || vertices > 65535 ||
      vertices !== source.getTotalVertices() || solid > 1 ||
      first % 3 || second % 3 || end > data.byteLength) return;
  const indices = [new Uint16Array(data, 48, first), new Uint16Array(data, 48 + first * 2, second)];
  if (indices.some(list => list.some(index => index >= vertices))) return;
  if (end < data.byteLength) {
    const original = source.getIndices();
    if (!original || original.length > 3 * 65536 || original.length % 3 || end + original.length / 3 * 2 !== data.byteLength) return;
    const order = new Uint16Array(data, end);
    const seen = new Uint8Array(order.length);
    const ordered = new Uint16Array(original.length);
    for (let i = 0; i < order.length; i++) {
      const face = order[i];
      if (face >= order.length || seen[face]) return;
      seen[face] = 1;
      for (let j = 0; j < 3; j++) ordered[3 * i + j] = original[3 * face + j];
    }
    // Só trocar depois de validar a permutação inteira. Ainda não há clones.
    source.setIndices(ordered, vertices);
  }
  baked.set(source, { solid: !!solid, indices });
}

/** Compartilhar atributos com a malha original e reutilizar os índices
 * pré-calculados por geometria e nível, inclusive no mapa de sombras. */
export function prepareDistantMeshes(meshes: readonly Mesh[]): void {
  if (!meshes.length) return;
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
      const detail = baked.get(source);
      if (!detail) continue;
      const material = mesh.material;
      if (material instanceof PBRMaterial && !material.backFaceCulling &&
          material.transparencyMode === PBRMaterial.PBRMATERIAL_OPAQUE &&
          !mesh.getScene().meshes.some(other => other.material === material &&
            (!(other instanceof Mesh) || other.geometry !== source)) &&
          detail.solid) {
        material.backFaceCulling = true;
        material.twoSidedLighting = false;
      }
      reduced = detail.indices.map(list => shareAttributes(mesh, list));
      cache.set(source, reduced);
    }
    reduced.forEach((geometry, i) => {
      if (!geometry) return;
      const lod = new Mesh(mesh.name + '_lod' + (i + 1), mesh.getScene());
      geometry.applyToMesh(lod);
      lod.material = mesh.material;
      lod.receiveShadows = mesh.receiveShadows;
      lod.sideOrientation = mesh.sideOrientation;
      mesh.useLODScreenCoverage = true;
      const diameter = diameters[i];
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

function shareAttributes(mesh: Mesh, far: Uint16Array): Geometry | null {
  if (!far.length) return null;
  const result = new Geometry(Geometry.RandomId(), mesh.getScene());
  for (const kind of mesh.getVerticesDataKinds()) {
    result.setVerticesBuffer(mesh.getVertexBuffer(kind)!, mesh.getTotalVertices());
  }
  result.setIndices(far, mesh.getTotalVertices());
  return result;
}
