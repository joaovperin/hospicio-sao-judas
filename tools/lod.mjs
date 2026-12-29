import { NodeIO } from '@gltf-transform/core';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Fração de triângulos desejada e erro relativo máximo por nível.
const levels = [
  { fraction: 0.2, error: 0.003 },
  { fraction: 0.05, error: 0.008 },
];

// As exportações do Trellis usam doubleSided até em sólidos fechados.
// Soldar apenas para a análise, sem mexer em normais ou UVs do modelo.
// Cada aresta precisa de uma correspondente no sentido inverso e o
// volume orientado deve ser positivo (ordem de vértices do glTF).
export function isClosedSolid(vertices, indices) {
  const remap = MeshoptSimplifier.generatePositionRemap(vertices, 3);
  const balance = new Map();
  function edge(a, b) {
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

// Agrupar triângulos que compartilham vértices para aproveitar o cache da GPU.
// O encoder também renumera vértices. Desfazer apenas a renumeração mantém
// os atributos compartilhados, inclusive nas costuras de UV e de normais.
export function orderTriangles(indices) {
  const ordered = new Uint32Array(indices);
  const [remap, count] = MeshoptEncoder.reorderMesh(ordered, true, false);
  const original = new Uint16Array(count);
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] < count) original[remap[i]] = i;
  }
  return Uint16Array.from(ordered, index => original[index]);
}

// Para a malha próxima basta guardar um número por triângulo. Não duplicar
// os três índices nem alterar os GLBs originais. Cada chave cabe em 48 bits.
function triangleOrder(indices) {
  const count = indices.length / 3;
  if (count > 65536) return new Uint16Array();
  const key = (a, i) => a[i] * 2 ** 32 + a[i + 1] * 65536 + a[i + 2];
  const faces = new Map();
  for (let i = 0; i < indices.length; i += 3) faces.set(key(indices, i), i / 3);
  if (faces.size !== count) return new Uint16Array();
  const ordered = orderTriangles(indices);
  const result = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    const face = faces.get(key(ordered, i * 3));
    if (face === undefined) return new Uint16Array();
    result[i] = face;
  }
  return result;
}

// O pacote de índices começa com o SHA-256 do GLB e quatro inteiros de
// 32 bits (vértices, sólido, contagem de cada nível). Depois dos índices
// u16 dos dois níveis pode vir a permutação u16 dos triângulos próximos.
export async function bakeIndices(bytes) {
  const doc = await new NodeIO().readBinary(bytes);
  const primitives = doc.getRoot().listMeshes().flatMap(m => m.listPrimitives());
  const p = primitives[0];
  if (primitives.length !== 1 || p.getMode() !== 4 || p.listTargets().length ||
      doc.getRoot().listSkins().length || !p.getIndices()) return Buffer.alloc(0);
  const positions = p.getAttribute('POSITION').getArray();
  const indices = new Uint32Array(p.getIndices().getArray());
  if (!(positions instanceof Float32Array) || positions.length / 3 > 65535 ||
      indices.length < 30000) return Buffer.alloc(0);
  await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
  const opaque = (p.getMaterial()?.getAlphaMode() ?? 'OPAQUE') === 'OPAQUE';
  const solid = isClosedSolid(positions, indices);
  const reduced = levels.map(({ fraction, error }) => {
    const [result] = MeshoptSimplifier.simplify(indices, positions, 3,
      Math.floor(indices.length * fraction / 3) * 3, error, ['Prune']);
    if (!result.length || result.length >= indices.length * 0.9) return new Uint16Array();
    return opaque ? orderTriangles(result) : new Uint16Array(result);
  });
  const header = new Uint32Array([positions.length / 3, Number(solid), ...reduced.map(a => a.length)]);
  const order = opaque ? triangleOrder(indices) : new Uint16Array();
  return Buffer.concat([createHash('sha256').update(bytes).digest(),
    Buffer.from(header.buffer), ...reduced.map(a => Buffer.from(a.buffer)), Buffer.from(order.buffer)]);
}

async function models() {
  const map = JSON.parse(await readFile('assets_map.json', 'utf8'));
  return Object.keys(map.assets).filter(f => /^assets\/models\/[\w.-]+\.glb$/.test(f));
}

export async function buildLods(sourceRoot, outputRoot) {
  const out = join(outputRoot, 'lod');
  await mkdir(out, { recursive: true });
  for (const file of await models()) {
    const data = await bakeIndices(await readFile(join(sourceRoot, file)));
    await writeFile(join(out, basename(file) + '.bin'), data);
  }
}

// Em desenvolvimento, calcular só os modelos solicitados. O Vite invalida
// o cache quando o arquivo de origem muda.
export function lodPlugin() {
  return {
    name: 'game-lod',
    async configureServer(server) {
      const files = new Map((await models()).map(f => ['/lod/' + basename(f) + '.bin', resolve(f)]));
      const cache = new Map();
      server.watcher.on('change', file => cache.delete(resolve(file)));
      server.middlewares.use(async (req, res, next) => {
        const file = files.get(req.url.split('?')[0]);
        if (!file) return next();
        try {
          if (!cache.has(file)) cache.set(file, readFile(file).then(bakeIndices));
          res.setHeader('Content-Type', 'application/octet-stream');
          res.end(await cache.get(file));
        } catch (error) {
          cache.delete(file);
          next(error);
        }
      });
    },
    async writeBundle({ dir }) { await buildLods('.', dir); },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2];
  await buildLods(root, root);
}
