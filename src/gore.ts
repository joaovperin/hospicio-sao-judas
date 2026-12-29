import {
  Scene, Mesh, MeshBuilder, TransformNode, Vector3, StandardMaterial,
  Color3, DynamicTexture, Texture,
} from '@babylonjs/core';
import { placeModel } from './assets';
import type { Mats } from './materials';

// ---------------------------------------------------------------------------
// Gore level: NO / SMALL / MEDIUM / FULL.
// - NO:       so pequenas gotas de sangue no chao dos quartos.
// - SMALL:    gotas + alguns membros isolados + decalhes de sangue.
// - MEDIUM:   mais membros + tronco caido na necropsia + mais decalhes.
// - FULL:     tudo + corpo inteiro ensanguentado na maca do necropsio +
//             visceras estilizadas + mais decalhes violentos.
// Tudo e OPCIONAL: se um GLB nao existir no manifest, aquele item e
// ignorado silenciosamente (o jogo nunca quebra por falta de asset).
// ---------------------------------------------------------------------------

export type GoreLevel = 'NO' | 'SMALL' | 'MEDIUM' | 'FULL';

const GORE_LEVELS: GoreLevel[] = ['NO', 'SMALL', 'MEDIUM', 'FULL'];

export function nextGoreLevel(cur: GoreLevel): GoreLevel {
  const i = GORE_LEVELS.indexOf(cur);
  return GORE_LEVELS[(i + 1) % GORE_LEVELS.length];
}

const LEVEL_KEY = 'hospicio_gore';

export function loadGoreLevel(): GoreLevel {
  try {
    const v = localStorage.getItem(LEVEL_KEY);
    if (v && (GORE_LEVELS as string[]).includes(v)) return v as GoreLevel;
  } catch { /* localStorage indisponivel */ }
  return 'SMALL';
}

export function saveGoreLevel(l: GoreLevel): void {
  try { localStorage.setItem(LEVEL_KEY, l); } catch { /* ignora */ }
}

// --- posicoes fixas (sem RNG em runtime: consistencia entre sessoes) --------

// decalhes de parede: [x, y, z, ry, w, h, nivel_minimo]
const WALL_DECALS: Array<[number, number, number, number, number, number, GoreLevel]> = [
  // necropsia
  [-12.47, 1.5, 10.5, Math.PI / 2, 1.4, 1.6, 'SMALL'],
  [-12.47, 1.1, 16.0, Math.PI / 2, 1.1, 1.3, 'MEDIUM'],
  [-7.0, 1.6, 19.87, Math.PI, 1.6, 1.5, 'MEDIUM'],   // parede do fundo (gavetas embaixo)
  // corredor
  [1.47, 1.3, 20.0, -Math.PI / 2, 0.9, 1.2, 'SMALL'],
  // quarto do hospicio
  [11.47, 1.5, 33.0, -Math.PI / 2, 1.3, 1.5, 'SMALL'],
  [6.7, 1.4, 37.87, Math.PI, 1.5, 1.4, 'MEDIUM'],
  [3.3, 1.2, 26.13, 0, 1.0, 1.2, 'MEDIUM'],
  // FULL: violencias extras
  [-2.9, 1.7, 9.0, Math.PI / 2, 1.7, 1.8, 'FULL'],   // parede oeste necropsia, junto a porta
  [1.62, 1.5, 26.0, -Math.PI / 2, 1.6, 1.7, 'FULL'], // corredor perto da porta do quarto
  [10.9, 1.6, 26.13, 0, 1.7, 1.8, 'FULL'],           // fundo do quarto
];

// gotas de sangue no chao: [x, z, raio, nivel_minimo, area]
// areas: 'necropsia' | 'quarto' | 'corredor'. Corredor so aparece em FULL.
const FLOOR_DROPS: Array<[number, number, number, GoreLevel, 'necropsia' | 'quarto' | 'corredor']> = [
  // necropsia (x [-12.6,-1.8], z [8,20])
  [-11.6, 10.0, 0.5, 'NO', 'necropsia'], [-4.4, 12.2, 0.35, 'NO', 'necropsia'],
  [-8.8, 15.6, 0.4, 'NO', 'necropsia'], [-6.2, 11.4, 0.3, 'NO', 'necropsia'],
  [-3.4, 17.8, 0.35, 'NO', 'necropsia'], [-10.4, 13.0, 0.3, 'NO', 'necropsia'],
  // quarto do hospicio (x [1.8,11.6], z [26,38])
  [4.6, 27.4, 0.4, 'NO', 'quarto'], [8.6, 30.8, 0.35, 'NO', 'quarto'],
  [5.4, 33.6, 0.3, 'NO', 'quarto'], [9.6, 36.4, 0.4, 'NO', 'quarto'],
  [2.9, 30.2, 0.3, 'NO', 'quarto'], [7.0, 28.6, 0.3, 'NO', 'quarto'],
  // extra medium/full
  [-7.4, 13.0, 0.7, 'MEDIUM', 'necropsia'], // embaixo da mesa de autofia
  [6.6, 35.6, 0.6, 'MEDIUM', 'quarto'],      // embaixo da maca do quarto
  // FULL: mais gotas no corredor principal (x [-1.6,1.6], z [0,44])
  [0.4, 5.0, 0.45, 'FULL', 'corredor'], [-0.7, 12.0, 0.4, 'FULL', 'corredor'],
  [0.9, 18.0, 0.5, 'FULL', 'corredor'], [-0.4, 24.0, 0.35, 'FULL', 'corredor'],
  [0.6, 30.0, 0.45, 'FULL', 'corredor'], [-0.9, 36.0, 0.4, 'FULL', 'corredor'],
  [0.2, 41.0, 0.5, 'FULL', 'corredor'], [1.1, 8.5, 0.35, 'FULL', 'corredor'],
  [-1.1, 27.5, 0.4, 'FULL', 'corredor'], [0.8, 33.5, 0.45, 'FULL', 'corredor'],
];

// membros espalhados (no chao): [modelo, x, z, ry, nivel_minimo, escala_alvo_m]
// Escalas calibradas CONTRA o corpo inteiro na maca (gore_body, ~1.7 m de
// comprimento): o tronco avulso tem ~metade do torso do corpo (~0.55-0.6 m),
// braco/perna ~0.6-0.7 m, cabeca ~0.3 m. Os GLBs saem EM PE (maior dimensao
// em Y): placeModel gira -90 em X (faceUp) para deitar; a rotacao Y do node
// espalha a direcao do deitado pelo chao.
const LIMB_SPOTS: Array<[string, number, number, number, GoreLevel, number]> = [
  ['gore_arm', -4.0, 10.6, 0.8, 'SMALL', 0.62],
  ['gore_leg', 8.9, 28.4, 2.1, 'SMALL', 0.68],
  ['gore_arm', 3.0, 35.8, -1.2, 'MEDIUM', 0.62],
  ['gore_leg', -10.8, 17.2, 0.3, 'MEDIUM', 0.68],
  ['gore_head', 6.0, 27.2, 1.9, 'MEDIUM', 0.3],
  ['gore_arm', -9.2, 11.8, 2.6, 'FULL', 0.62],
  ['gore_leg', 2.8, 32.6, -0.6, 'FULL', 0.68],
  // tronco caido perto da mesa de autofia (medium) e no quarto (full)
  ['gore_torso', -5.2, 11.9, 1.4, 'MEDIUM', 0.55],
  ['gore_torso', 9.4, 33.2, -2.4, 'FULL', 0.55],
  // FULL: um corpo DESPEDACADO espalhado em cada quarto (todos os membros)
  // necropsia
  ['gore_head', -8.4, 12.6, 0.5, 'FULL', 0.3],
  ['gore_arm', -6.4, 15.4, -1.9, 'FULL', 0.62],
  ['gore_leg', -11.2, 11.2, 1.1, 'FULL', 0.68],
  // quarto do hospicio
  ['gore_head', 4.4, 33.4, -0.8, 'FULL', 0.3],
  ['gore_arm', 8.2, 27.6, 2.9, 'FULL', 0.62],
  ['gore_leg', 4.9, 36.9, 0.2, 'FULL', 0.68],
  ['gore_torso', 10.2, 31.4, -1.6, 'FULL', 0.55],
  // FULL: viscera solta no chao (necropsia e quarto)
  ['gore_guts', -7.8, 14.2, 1.2, 'FULL', 0.5],
  ['gore_guts', 5.8, 30.4, -0.9, 'FULL', 0.5],
];

const LEVEL_RANK: Record<GoreLevel, number> = { NO: 0, SMALL: 1, MEDIUM: 2, FULL: 3 };

// ---------------------------------------------------------------------------
// Sangue procedural: gotas e escorrido EM VERMELHO com brilho umido.
// O alpha vem da transparencia do canvas (clearRect); a cor e vermelha
// escura com variacao, e o material leva specular + emissive para o sangue
// brilhar sob a lanterna (nao fica preto no escuro).
// ---------------------------------------------------------------------------

function bloodDropTexture(scene: Scene, name: string): Texture {
  const size = 256;
  const dt = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = dt.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  // salpicado central com gotas irregulares em vermelho escuro
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.pow(Math.random(), 0.6) * size * 0.42;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d;
    const r = 1.5 + Math.random() * 9 * (1 - d / (size * 0.5));
    const rr = 90 + Math.random() * 80;   // vermelho
    const gg = (rr * 0.12) | 0;          // pouco verde
    const bb = (rr * 0.10) | 0;          // pouco azul
    ctx.fillStyle = `rgba(${rr | 0}, ${gg}, ${bb}, ${0.6 + Math.random() * 0.35})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + Math.random() * 0.8), a, 0, Math.PI * 2);
    ctx.fill();
  }
  dt.update();
  dt.hasAlpha = true;
  return dt;
}

function bloodSmearTexture(scene: Scene, name: string): Texture {
  const w = 256, h = 512;
  const dt = new DynamicTexture(name, { width: w, height: h }, scene, true);
  const ctx = dt.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, w, h);
  // escorrido vertical: manchas alongadas caindo de cima, vermelho vivo
  for (let i = 0; i < 26; i++) {
    const x = 20 + Math.random() * (w - 40);
    const y0 = Math.random() * h * 0.35;
    const len = h * (0.25 + Math.random() * 0.6);
    const wd = 4 + Math.random() * 14;
    const rr = 110 + Math.random() * 70;
    const gg = (rr * 0.13) | 0;
    const bb = (rr * 0.11) | 0;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + len);
    grad.addColorStop(0, `rgba(${rr | 0}, ${gg}, ${bb}, 0.9)`);
    grad.addColorStop(1, `rgba(${(rr * 0.5) | 0}, ${(gg * 0.5) | 0}, ${(bb * 0.5) | 0}, 0.2)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y0 + len / 2, wd, len / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    // gota na ponta
    ctx.beginPath();
    ctx.ellipse(x, y0 + len, wd * 0.8, wd * 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  dt.update();
  dt.hasAlpha = true;
  return dt;
}

function bloodMaterial(scene: Scene, name: string, tex: Texture): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.useAlphaFromDiffuseTexture = true;
  m.transparencyMode = 2; // ALPHATEST blend simples
  // sangue molhado: specular forte e vermeelho + emissive vermelho escuro para
  // BRILHAR sob a lanterna (sem isso o sangue parece preto no escuro).
  m.specularColor = new Color3(0.9, 0.25, 0.2);
  m.specularPower = 32;
  m.emissiveColor = new Color3(0.22, 0.03, 0.02);
  m.backFaceCulling = false;
  m.disableDepthWrite = true; // decals sobrepostos sem z-fight estranho
  return m;
}

// ---------------------------------------------------------------------------

export interface GoreResult {
  root: TransformNode;
  meshes: Mesh[];      // para sombra (membros/corpo)
  decals: Mesh[];      // para nao poluir o casters de sombra
}

/**
 * Cria todo o conteudo de gore para `level`. Assincrono (carrega GLBs do
 * manifest). Se um asset nao existir, aquele item e pulado. Nunca lancaca
 * excecao para o jogo: falha vira skip.
 */
export async function placeGore(
  scene: Scene,
  world: TransformNode,
  _mats: Mats,
  level: GoreLevel,
  manifest: Record<string, string> | null,
): Promise<GoreResult> {
  const root = new TransformNode('goreRoot', scene);
  root.parent = world;
  const meshes: Mesh[] = [];
  const decals: Mesh[] = [];
  const rank = LEVEL_RANK[level];

  // --- decalhes de parede ---------------------------------------------------
  const wallTex = bloodSmearTexture(scene, 'goreWallTex');
  const wallMat = bloodMaterial(scene, 'goreWallMat', wallTex);
  for (let i = 0; i < WALL_DECALS.length; i++) {
    const [x, y, z, ry, w, h, min] = WALL_DECALS[i];
    if (LEVEL_RANK[min] > rank) continue;
    const p = MeshBuilder.CreatePlane('goreWall' + i, { width: w, height: h }, scene);
    p.position.set(x, y, z);
    p.rotation.y = ry;
    p.rotation.z = (Math.random() - 0.5) * 0.2;
    p.material = wallMat;
    p.isPickable = false;
    p.parent = root;
    decals.push(p);
  }

  // --- gotas no chao (quartos; corredor so em FULL) ----------------------------
  const dropTex = bloodDropTexture(scene, 'goreDropTex');
  const dropMat = bloodMaterial(scene, 'goreDropMat', dropTex);
  for (let i = 0; i < FLOOR_DROPS.length; i++) {
    const [x, z, r, min, area] = FLOOR_DROPS[i];
    if (LEVEL_RANK[min] > rank) continue;
    if (area === 'corredor' && rank < LEVEL_RANK.FULL) continue;
    const d = MeshBuilder.CreateGround('goreDrop' + i, { width: r * 2, height: r * 2 }, scene);
    d.position.set(x, 0.012, z);
    d.rotation.y = Math.random() * Math.PI;
    d.material = dropMat;
    d.isPickable = false;
    d.parent = root;
    decals.push(d);
  }

  // --- membros GLB -------------------------------------------------------------
  // (sem manifest nao ha GLB: o bloco FULL ainda roda, so sem o corpo na maca)
  for (let i = 0; manifest && i < LIMB_SPOTS.length; i++) {
    const [model, x, z, ry, min, scale] = LIMB_SPOTS[i];
    if (LEVEL_RANK[min] > rank) continue;
    const node = new TransformNode('goreLimb' + i, scene);
    node.parent = root;
    node.position.set(x, 0, z);
    node.rotation.y = ry;
    try {
      const res = await placeModel(
        scene, node,
        { id: 'goreLimb' + i, model, targetLength: scale, collide: false, faceUp: true },
        manifest,
      );
      if (!res) { node.dispose(); continue; }
      // faceUp deita o membro (Y -> Z). A direcao do deitado vem da rotacao Y
      // do node (ry em LIMB_SPOTS); um giro Z leve da variedade.
      for (const m of res.meshes) {
        if (m instanceof Mesh) meshes.push(m);
      }
      // poça de sangue sob o membro (deitado sangra embaixo)
      const pool = MeshBuilder.CreateGround('gorePool' + i, { width: scale * 2.2, height: scale * 2.2 }, scene);
      pool.position.set(x, 0.013, z);
      pool.rotation.y = ry;
      pool.material = dropMat;
      pool.isPickable = false;
      pool.parent = root;
      decals.push(pool);
    } catch {
      node.dispose();
    }
  }

  // --- corpo inteiro na maca do necropsio (gurneyM0) — FULL --------------------
  if (rank >= LEVEL_RANK.FULL) {
    // viscera: mancha grande sob a mesa de autofia (independe da maca existir)
    const visc = MeshBuilder.CreateGround('goreViscera', { width: 1.6, height: 1.6 }, scene);
    visc.position.set(-7, 0.014, 13.5);
    visc.material = dropMat;
    visc.isPickable = false;
    visc.parent = root;
    decals.push(visc);

    const maca = scene.transformNodes.find(t => t.name === 'gurneyM0');
    if (maca) {
      try {
        const res = await placeModel(
          scene, maca,
          { id: 'goreBody', model: 'gore_body', targetLength: 1.7, collide: false },
          manifest,
        );
        if (res) {
          // deita sobre a maca (a maca fica a ~0.9 m): sobe o container
          const glb = maca.getChildTransformNodes().find(t => t.name === 'goreBody_glb');
          if (glb) glb.position.y += 0.92;
          for (const m of res.meshes) {
            if (m instanceof Mesh) meshes.push(m);
          }
          // sangue escorrendo da maca: poças grandes sob o corpo
          for (const [pi, px, pz, pr] of [
            [0, -11.6, 9.6, 1.3], [1, -11.6, 10.8, 1.0], [2, -10.9, 10.2, 0.7],
          ] as Array<[number, number, number, number]>) {
            const pool = MeshBuilder.CreateGround('goreBodyPool' + pi, { width: pr * 2, height: pr * 2 }, scene);
            pool.position.set(px, 0.013, pz);
            pool.rotation.y = Math.random() * Math.PI;
            pool.material = dropMat;
            pool.isPickable = false;
            pool.parent = root;
            decals.push(pool);
          }
        }
      } catch { /* skip */ }
    }
  }

  // Cada plano mantém seus UVs. Os grupos compartilham material e não
  // participam de colisões nem da lista de sombras.
  const batches: Mesh[] = [];
  for (const material of [wallMat, dropMat]) {
    const group = decals.filter(d => d.material === material);
    const merged = group.length > 1 && Mesh.MergeMeshes(group, true);
    if (merged) {
      merged.name = 'goreMerged_' + material.name;
      merged.parent = root;
      merged.isPickable = false;
      batches.push(merged);
    } else {
      batches.push(...group);
    }
  }
  return { root, meshes, decals: batches };
}
