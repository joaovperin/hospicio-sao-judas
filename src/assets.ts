import {
  Scene, Mesh, MeshBuilder, TransformNode, Vector3, Texture, AbstractMesh,
  SceneLoader,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import type { Mats } from './materials';

/** Resolve packaged assets beside the current app URL (Vite, itch.io, Electron). */
export function assetUrl(file: string): string {
  const relative = file.replace(/^[\\/]+/, '').split(/[\\/]/).map(encodeURIComponent).join('/');
  return new URL(relative, document.baseURI).href;
}

// ---------------------------------------------------------------------------
// Carregamento assincrono dos assets gerados (GLB/Krea) com fallback.
// Se o arquivo nao existir ou falhar, o jogo segue com os procedurais.
// ---------------------------------------------------------------------------

export interface PropPlacement {
  id: string;                 // id unico do placement (colisor)
  model: string;              // nome no manifest, ex: 'mdl_wheelchair'
  targetHeight?: number;      // altura em metros para normalizar escala
  targetLength?: number;      // comprimento (maior dimensao horizontal) em metros
  collide?: boolean;          // cria caixa de colisao invisivel
  collideSize?: { w: number; h: number; d: number }; // tamanho do colisor (metros, espaco do node)
  faceUp?: boolean;           // girar 90deg em X se o modelo vier "deitado"
}

export interface PlacementResult {
  meshes: AbstractMesh[];     // meshes visiveis do modelo (para sombra)
  collider: Mesh | null;
}

/** Carrega um GLB e retorna as mesh filhas do node raiz criado. */
async function appendGlb(scene: Scene, url: string, container: TransformNode): Promise<AbstractMesh[]> {
  const before = new Set(scene.meshes);
  await SceneLoader.AppendAsync('', url, scene, undefined, undefined, '.glb');
  const added = scene.meshes.filter(m => !before.has(m));
  const roots = added.filter(m => !m.parent);
  for (const r of roots) {
    r.parent = container;
  }
  return added.filter(m => m.getTotalVertices() > 0);
}

/**
 * Carrega um modelo do manifest e o instacia em `node` (TransformNode do
 * world) normalizado por altura/comprimento realista. Retorna null se o
 * asset nao existe ou falhou (o chamador mantém o procedural).
 */
export async function placeModel(
  scene: Scene,
  node: TransformNode,
  placement: PropPlacement,
  manifest: Record<string, string> | null,
): Promise<PlacementResult | null> {
  const file = manifest?.[placement.model];
  if (!file) return null;
  const url = assetUrl(file);
  try {
    // FileExists nao e tipado publico; usamos fetch HEAD
    const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
    if (!head || !head.ok) return null;
    const container = new TransformNode(placement.id + '_glb', scene);
    container.parent = node;
    const meshes = await appendGlb(scene, url, container);
    if (!meshes.length) { container.dispose(); return null; }

    if (placement.faceUp) {
      // modelos Trellis as vezes saem deitados (Y = profundidade): gira
      container.rotation.x = -Math.PI / 2;
    }
    container.computeWorldMatrix(true);

    // bounding box no espaco do node (antes de aplicar escala)
    let min = new Vector3(Infinity, Infinity, Infinity);
    let max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of meshes) {
      m.computeWorldMatrix(true);
      const bb = m.getBoundingInfo().boundingBox;
      min = Vector3.Minimize(min, bb.minimumWorld);
      max = Vector3.Maximize(max, bb.maximumWorld);
    }
    const size = max.subtract(min);
    const center = min.add(max).scale(0.5);

    // normaliza escala por altura e/ou comprimento realista
    let scale = 1;
    if (placement.targetHeight && size.y > 0.001) scale = placement.targetHeight / size.y;
    if (placement.targetLength) {
      const horiz = Math.max(size.x, size.z);
      if (horiz > 0.001) scale = placement.targetLength / horiz;
    }
    container.scaling.scaleInPlace(scale);
    container.computeWorldMatrix(true);

    // reposiciona: centro horizontal em 0, base em Y=0 (relativo ao node)
    const sMin = min.subtract(center).scale(scale);
    const sMax = max.subtract(center).scale(scale);
    const sSize = sMax.subtract(sMin);
    const sCenter = sMin.add(sMax).scale(0.5);
    container.position.set(-sCenter.x, -sMin.y, -sCenter.z);

    // sombras + colisor
    const vis = meshes.filter(m => m instanceof Mesh);
    for (const m of vis) {
      m.receiveShadows = true;
    }
    let collider: Mesh | null = null;
    if (placement.collide) {
      // Colisor solido e generoso para o jogador "bater e parar". IMPORTANTE:
      // parentamos ao node ANTES de definir a posicao local; se parentar
      // depois, o Babylon reinterpreta a posicao mundial e o colisor fica
      // deslocado do modelo (nao colide). Padding + tamanho minimo evitam que
      // o ellipsoid escorregue ou passe por cima de objetos baixos.
      const pad = 0.25;
      const cs = placement.collideSize;
      const w = cs ? cs.w : Math.max(sSize.x + pad, 0.6);
      const h = cs ? cs.h : Math.max(sSize.y + 0.1, 0.9); // altura minima 0.9 (corpo)
      const d = cs ? cs.d : Math.max(sSize.z + pad, 0.6);
      collider = MeshBuilder.CreateBox(placement.id + '_col', { width: w, height: h, depth: d }, scene);
      collider.parent = node;                       // parenta primeiro
      collider.position.set(0, h / 2, 0);           // depois a posicao local
      collider.isVisible = false;
      collider.checkCollisions = true;
    }
    return { meshes: vis, collider };
  } catch (e) {
    console.warn('[assets] falha ao carregar', url, e);
    return null;
  }
}

/** Le assets/manifest.json; mapeia id -> arquivo relativo. Null se indisponivel. */
export async function loadManifest(): Promise<Record<string, string> | null> {
  try {
    const res = await fetch(assetUrl('assets/manifest.json'));
    if (!res.ok) return null;
    const data = await res.json() as { assets?: Array<{ id: string; arquivo: string; status: string }> };
    const map: Record<string, string> = {};
    for (const a of data.assets ?? []) {
      if (a.status === 'ok' && a.arquivo) map[a.id] = a.arquivo;
    }
    return Object.keys(map).length ? map : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Texturas dos assets (Krea). Cada uma tem um fallback procedural.
// ---------------------------------------------------------------------------

export function assetTexture(
  scene: Scene, manifest: Record<string, string> | null, key: string, url: string,
  fallback: () => Texture,
): Texture {
  const file = manifest?.[key];
  if (!file) return fallback();
  const path = url || assetUrl(file);
  const tex = new Texture(path, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE,
    undefined, () => {
      console.warn('[assets] textura nao carregou, usando procedural:', path);
    });
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}
