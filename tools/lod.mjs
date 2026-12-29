import { NodeIO } from '@gltf-transform/core';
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

// O pacote de índices começa com o SHA-256 do GLB e quatro inteiros de
// 32 bits (vértices, sólido, contagem de cada nível). Os índices são u16.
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
  await MeshoptSimplifier.ready;
  const solid = isClosedSolid(positions, indices);
  const reduced = levels.map(({ fraction, error }) => {
    const [result] = MeshoptSimplifier.simplify(indices, positions, 3,
      Math.floor(indices.length * fraction / 3) * 3, error, ['Prune']);
    return new Uint16Array(result.length < indices.length * 0.9 ? result : []);
  });
  const header = new Uint32Array([positions.length / 3, Number(solid), ...reduced.map(a => a.length)]);
  return Buffer.concat([createHash('sha256').update(bytes).digest(),
    Buffer.from(header.buffer), ...reduced.map(a => Buffer.from(a.buffer))]);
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
