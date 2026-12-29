import {
  Scene, Mesh, MeshBuilder, TransformNode, Vector3, StandardMaterial, Color3,
  PointLight, PBRMaterial, Light, type AbstractMesh, type SubMesh,
} from '@babylonjs/core';
import type { SurfaceTextures } from './assets';
import { buildMaterials, Mats } from './materials';
import { wheelchair, gurney, hospitalBed, coldDrawer, autopsyTable, ivStand, chair, papers, fluorescentFixture, emergencyLight } from './props';

// ---------------------------------------------------------------------------
// Construção do mundo: corredor, portas, necropsia, quarto do hospicio.
// Layout (eixo Z = corredor, do spawn em direcao ao fim):
//   corredor:  x [-1.6, 1.6], z [0, 44]
//   necropsia: x [-12.6, -1.8], z [8, 20]   (porta na parede do corredor, z=14.4)
//   hospicio:  x [1.8, 11.6], z [26, 38]    (porta na parede do corredor, z=32)
// ---------------------------------------------------------------------------

export interface ManagedLightDef {
  light: PointLight;
  radius: number;      // raio de efeito em metros (culling do LightDirector)
  baseIntensity: number;
  priority: number;
}

export const isEmergencyLight = (l: Light): boolean => l.name.startsWith('em');

export interface WorldResult {
  colliders: Mesh[];        // meshes que bloqueiam o jogador
  casters: Mesh[];          // candidatos a sombra da lanterna
  fluorescentTubes: Mesh[]; // tubulos emissivos que piscam
  managedLights: ManagedLightDef[]; // luzes de ponto gerenciadas por distancia
  fluorescentLights: PointLight[];  // subconjunto piscante (fluorescentes)
  emergencyLights: PointLight[];    // subconjunto pulsante (emergenciais)
  flickerRoot: TransformNode;
  mats: Mats;
}

const WALL_H = 3.2;
const WEST_DOOR: [number, number] = [13.2, 15.6];
const EAST_DOOR: [number, number] = [30.8, 33.2];

/** Projeta os extremos da caixa sobre a parede que separa câmera e objeto.
 * Se a projeção inteira fica fora da porta, a parede cobre toda a malha.
 * Na soleira e em caixas que cruzam a parede, manter o desenho normal. */
export function behindWall(eye: Vector3, min: Vector3, max: Vector3): boolean {
  const west = (eye.x > -1.55 && max.x < -1.8) || (eye.x < -1.85 && min.x > -1.6);
  const east = (eye.x < 1.55 && min.x > 1.8) || (eye.x > 1.85 && max.x < 1.6);
  if (!west && !east) return false;
  // Algumas bases de objetos atravessam o piso em poucos centímetros.
  // Só a parte entre o piso e o teto é visível de dentro do prédio.
  if (min.z < 0 || max.z > 44 || eye.y < 0 || eye.y > WALL_H) return false;
  const [start, end] = west ? WEST_DOOR : EAST_DOOR;
  const dx = (west ? -1.7 : 1.7) - eye.x;
  const a = dx / (min.x - eye.x), b = dx / (max.x - eye.x);
  const low = min.z - eye.z, high = max.z - eye.z;
  return eye.z + Math.max(a * high, b * high) < start ||
         eye.z + Math.min(a * low, b * low) > end;
}

function nearestDistanceSquared(eye: Vector3, mesh: SubMesh) {
  const { minimumWorld: min, maximumWorld: max } = mesh.getBoundingInfo().boundingBox;
  const x = Math.max(min.x - eye.x, eye.x - max.x, 0);
  const y = Math.max(min.y - eye.y, eye.y - max.y, 0);
  const z = Math.max(min.z - eye.z, eye.z - max.z, 0);
  return x * x + y * y + z * z;
}

export function cullStaticWorld(scene: Scene): void {
  // Desenhar os opacos próximos primeiro evita sombrear pixels já cobertos.
  scene.setRenderingOrder(0, (a, b) => {
    const eye = scene.activeCamera!.globalPosition;
    return nearestDistanceSquared(eye, a) - nearestDistanceSquared(eye, b);
  });
  // Somente a lista da câmera muda. Sombras e colisões têm listas próprias.
  const candidates = { data: [] as AbstractMesh[], length: 0 };
  for (const mesh of scene.meshes) {
    if (mesh.getTotalVertices() && !mesh.isBlocked && !mesh.skeleton && !mesh.billboardMode) mesh.freezeWorldMatrix();
  }
  const all = scene.getActiveMeshCandidates;
  scene.getActiveMeshCandidates = () => {
    if (!scene.activeCamera || scene.skipFrustumClipping) return all();
    const eye = scene.activeCamera.globalPosition;
    candidates.length = 0;
    for (const mesh of scene.meshes) {
      if (mesh.isWorldMatrixFrozen) {
        const box = mesh.getBoundingInfo().boundingBox;
        if (behindWall(eye, box.minimumWorld, box.maximumWorld)) continue;
      }
      candidates.data[candidates.length++] = mesh;
    }
    return candidates;
  };
}

export function buildWorld(scene: Scene, textures?: SurfaceTextures): WorldResult {
  const mats = buildMaterials(scene, textures);
  const colliders: Mesh[] = [];
  const fluorescentTubes: Mesh[] = [];
  const fluorescentLights: PointLight[] = [];
  const emergencyBulbs: Mesh[] = [];
  const emergencyLights: PointLight[] = [];

  const casters: Mesh[] = [];
  const managedLights: ManagedLightDef[] = [];

  const world = new TransformNode('world', scene);

  const addBox = (
    name: string, w: number, h: number, d: number,
    x: number, y: number, z: number, mat: PBRMaterial | StandardMaterial,
    collide = true, cast = false, ry = 0,
  ): Mesh => {
    const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.material = mat;
    m.parent = world;
    m.receiveShadows = true;
    if (collide) {
      // Colisor solido da parede: caixa invisivel com folga para o ellipsoid da
      // camera (raio XZ 0.12) colidir de forma fiable ("bater e parar"). Pad
      // generoso garante que o ellipsoid nao encaixe na parede fina nem escorregue.
      const pad = 0.12;
      const col = MeshBuilder.CreateBox(name + '_col', { width: w + pad, height: h + pad * 2, depth: d + pad }, scene);
      col.position.set(x, y + pad, z); // sobe um pouco: colisor nao fica abaixo do piso
      col.rotation.y = ry;
      col.isVisible = false;
      col.checkCollisions = true;
      col.parent = world;
      colliders.push(col);
    }
    if (cast) casters.push(m);
    return m;
  };

  // Parede do corredor em dois tons: precisao de UV por faixa.
  const wallBands = (name: string, x: number, z0: number, z1: number, gaps: Array<[number, number]> = []) => {
    // gaps: [zStart, zEnd] onde a parede nao existe (portas/vao)
    const segs: Array<[number, number]> = [];
    let cur = z0;
    for (const [a, b] of gaps) { segs.push([cur, a]); cur = b; }
    segs.push([cur, z1]);
    for (const [a, b] of segs) {
      const len = b - a;
      if (len <= 0.01) continue;
      const cz = (a + b) / 2;
      addBox(name + 'L', 0.2, 1.35, len, x, 0.675, cz, mats.wallLower);
      addBox(name + 'U', 0.2, WALL_H - 1.35, len, x, 1.35 + (WALL_H - 1.35) / 2, cz, mats.tileUpper);
    }
  };

  // --- Piso e teto do corredor -------------------------------------------------
  const corridorFloor = MeshBuilder.CreateGround('corridorFloor', { width: 3.4, height: 44.4 }, scene);
  corridorFloor.position.set(0, 0, 22);
  corridorFloor.material = mats.floor;
  corridorFloor.parent = world;
  corridorFloor.receiveShadows = true;

  const corridorCeil = MeshBuilder.CreateGround('corridorCeil', { width: 3.4, height: 44.4 }, scene);
  corridorCeil.position.set(0, WALL_H, 22);
  corridorCeil.rotation.z = Math.PI;
  corridorCeil.material = mats.ceiling;
  corridorCeil.parent = world;

  // --- Paredes do corredor -------------------------------------------------------
  // lado esquerdo (x=-1.7): unico vao = porta do necropsio (z 13.2 a 15.6)
  wallBands('wallW', -1.7, 0, 44, [WEST_DOOR]);
  // lado direito (x=1.7): vao = porta do hospicio (z 30.8 a 33.2)
  wallBands('wallE', 1.7, 0, 44, [EAST_DOOR]);

  // parede do fundo do corredor
  addBox('endWall', 3.6, WALL_H, 0.2, 0, WALL_H / 2, 44.1, mats.tileUpper);
  // parede atras do spawn (fecha a sala de entrada)
  addBox('startWall', 3.6, WALL_H, 0.2, 0, WALL_H / 2, -0.1, mats.wallLower);

  // --- Portas --------------------------------------------------------------------
  // Porta de aco do necropsio (meio aberta, encostada na parede)
  const doorN = addBox('doorNecropsy', 0.08, 2.3, 1.15, -1.35, 1.15, 13.75, mats.doorMetal, true, true, -0.5);
  void doorN;
  // batente
  addBox('frameN', 0.24, 2.5, 0.12, -1.7, 1.25, 13.15, mats.rustDark, false);
  addBox('frameN2', 0.24, 2.5, 0.12, -1.7, 1.25, 15.65, mats.rustDark, false);
  addBox('lintelN', 0.24, 0.7, 2.62, -1.7, 2.85, 14.4, mats.concrete, false);

  // Porta de madeira do hospicio (entreaberta)
  const doorH = addBox('doorHospicio', 1.1, 2.25, 0.07, 1.25, 1.125, 30.55, mats.door, true, true, 0.7);
  void doorH;
  addBox('frameH', 0.24, 2.45, 0.12, 1.7, 1.22, 30.7, mats.wood, false);
  addBox('frameH2', 0.24, 2.45, 0.12, 1.7, 1.22, 33.3, mats.wood, false);
  addBox('lintelH', 0.24, 0.75, 2.72, 1.7, 2.83, 32, mats.concrete, false);

  // Portas de celula ao longo do corredor (fechadas, decorativas) - vao falso com porta
  for (const z of [6, 20, 38]) {
    addBox('cellDoor' + z, 0.1, 2.3, 1.1, 1.68, 1.15, z, mats.doorMetal, false, true);
    // janelinha de observacao escura
    addBox('cellGlass' + z, 0.12, 0.3, 0.4, 1.68, 1.85, z, mats.darkness, false);
  }

  // --- Sala de necropsia -----------------------------------------------------------
  buildMorgue(scene, world, mats, addBox, casters, {
    colliders, fluorescentTubes, fluorescentLights, emergencyBulbs, emergencyLights, casters, managedLights,
  });

  // --- Quarto do hospicio ------------------------------------------------------------
  buildWard(scene, world, mats, addBox, casters, {
    colliders, fluorescentTubes, fluorescentLights, emergencyBulbs, emergencyLights, casters, managedLights,
  });

  // --- Luminarias do corredor ------------------------------------------------------------
  const fixtureZ = [3, 8, 13, 18, 23, 28, 33, 38, 42];
  fixtureZ.forEach((z, i) => {
    const node = new TransformNode('fix' + i, scene);
    node.parent = world;
    node.position.set(0, WALL_H - 0.04, z);
    const { tube } = fluorescentFixture(scene, mats, node, 1.2);
    fluorescentTubes.push(tube);
    // todas as luminarias tem luz real; o LightDirector culla as distantes
    const l = new PointLight('fixL' + i, new Vector3(0, WALL_H - 0.3, z), scene);
    l.falloffType = Light.FALLOFF_STANDARD;
    l.diffuse = new Color3(0.75, 0.85, 0.7);
    l.range = 10;
    l.setEnabled(false); // o director assume o controle
    fluorescentLights.push(l);
    managedLights.push({ light: l, radius: 9, baseIntensity: 6, priority: 1 });
  });

  // luz de emergencia vermelha no necropsio: prioridade alta (atmosfera)
  const emN = new TransformNode('emN', scene);
  emN.parent = world;
  emN.position.set(-1.62, 2.6, 14.4);
  const bulbN = emergencyLight(scene, mats, emN);
  emergencyBulbs.push(bulbN);
  const emNL = new PointLight('emNL', new Vector3(-2.2, 2.4, 14.4), scene);
  emNL.falloffType = Light.FALLOFF_STANDARD;
  emNL.diffuse = new Color3(1, 0.08, 0.06);
  emNL.range = 9;
  emNL.setEnabled(false);
  emergencyLights.push(emNL);
  managedLights.push({ light: emNL, radius: 8, baseIntensity: 4.5, priority: 2 });

  // luz de emergencia vermelha no fim do corredor (de volta, com culling)
  const emE = new TransformNode('emE', scene);
  emE.parent = world;
  emE.position.set(1.62, 2.6, 41);
  const bulbE = emergencyLight(scene, mats, emE);
  emergencyBulbs.push(bulbE);
  const emEL = new PointLight('emEL', new Vector3(1.0, 2.4, 41), scene);
  emEL.falloffType = Light.FALLOFF_STANDARD;
  emEL.diffuse = new Color3(1, 0.08, 0.06);
  emEL.range = 9;
  emEL.setEnabled(false);
  emergencyLights.push(emEL);
  managedLights.push({ light: emEL, radius: 9, baseIntensity: 4.5, priority: 2 });

  return { colliders, casters, fluorescentTubes, managedLights, fluorescentLights, emergencyLights, flickerRoot: world, mats };
}

interface RoomCtx {
  colliders: Mesh[];
  casters: Mesh[];
  fluorescentTubes: Mesh[];
  fluorescentLights: PointLight[];
  emergencyBulbs: Mesh[];
  emergencyLights: PointLight[];
  managedLights: ManagedLightDef[];
}

type AddBox = (
  name: string, w: number, h: number, d: number,
  x: number, y: number, z: number, mat: PBRMaterial | StandardMaterial,
  collide?: boolean, cast?: boolean, ry?: number,
) => Mesh;

function roomShell(
  scene: Scene, world: TransformNode, mats: Mats, addBox: AddBox, ctx: RoomCtx,
  x0: number, x1: number, z0: number, z1: number, doorSide: 'x0' | 'x1',
): void {
  const w = x1 - x0, d = z1 - z0;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  // piso e teto
  const floor = MeshBuilder.CreateGround('roomFloor', { width: w, height: d }, scene);
  floor.position.set(cx, 0.001, cz);
  floor.material = mats.floor;
  floor.parent = world;
  floor.receiveShadows = true;
  const ceil = MeshBuilder.CreateGround('roomCeil', { width: w, height: d }, scene);
  ceil.position.set(cx, WALL_H, cz);
  ceil.rotation.z = Math.PI;
  ceil.material = mats.ceiling;
  ceil.parent = world;
  // paredes (com offsets para fora da sala, sem sobrepor as paredes do corredor).
  // IMPORTANTE: as DUAS laterais (x0 e x1) precisam existir — a do lado da
  // porta tem o vao; a do outro lado e solida. Sem isso o jogador atravessava
  // o fundo da sala (parede ausente -> "fundo preto infinito").
  const outX0 = 0.2; // espessura 0.2 deslocada p/ fora
  addBox('rwN', w + 0.4, WALL_H, 0.2, cx, WALL_H / 2, z1 + 0.1, mats.tileUpper);
  addBox('rwS', w + 0.4, WALL_H, 0.2, cx, WALL_H / 2, z0 - 0.1, mats.tileUpper);
  const gapZ = (z0 + z1) / 2;
  const segL = gapZ - 1.2 - z0, segR = z1 - (gapZ + 1.2);
  // parede com a porta (lado do corredor): dois segmentos + verga sobre o vao
  const doorX = doorSide === 'x0' ? x0 + outX0 : x1 - outX0;
  const doorPrefix = doorSide === 'x0' ? 'rwW' : 'rwE';
  addBox(doorPrefix + '1', 0.2, WALL_H, segL, doorX, WALL_H / 2, z0 + segL / 2, mats.tileUpper);
  addBox(doorPrefix + '2', 0.2, WALL_H, segR, doorX, WALL_H / 2, z1 - segR / 2, mats.tileUpper);
  addBox('rwLintel', 0.2, WALL_H - 2.4, 2.4, doorX, 2.4 + (WALL_H - 2.4) / 2, gapZ, mats.concrete, false);
  // parede OPOSTA (fundo da sala): solida, fecha o ambiente. Fica no limite
  // exato (x0/x1) para nao cobrir detalhes internos (ex: janelas do hospicio
  // na parede leste, que ficam na frente e continuam visiveis).
  const farX = doorSide === 'x0' ? x1 : x0;
  const farPrefix = doorSide === 'x0' ? 'rwE' : 'rwW';
  addBox(farPrefix + 'Far', 0.2, WALL_H, d, farX, WALL_H / 2, cz, mats.tileUpper);
}

function buildMorgue(
  scene: Scene, world: TransformNode, mats: Mats, addBox: AddBox, casters: Mesh[], ctx: RoomCtx,
): void {
  roomShell(scene, world, mats, addBox, ctx, -12.6, -1.8, 8, 20, 'x1');

  // parede de gavetas (fria) no fundo da sala (z=19.9)
  const bankX = -7;
  for (let i = 0; i < 6; i++) {
    const gx = -11 + (i % 3) * 2.0;
    const gy = 0.5 + Math.floor(i / 3) * 0.62;
    const frame = addBox('drawerFrame' + i, 1.0, 0.56, 1.9, gx, gy + 0.2, 18.9, mats.rustDark, true, true);
    void frame;
    const open = [0, 0.7, 0, 1.1, 0, 0.45][i];
    const drawerNode = new TransformNode('drawerNode' + i, scene);
    drawerNode.parent = world;
    drawerNode.position.set(gx, gy + 0.2, 18.9);
    coldDrawer(scene, mats, drawerNode, open);
    drawerNode.getChildMeshes().forEach(m => casters.push(m as Mesh));
  }

  // mesa de autofia central com corpo coberto
  const tableNode = new TransformNode('autopsyT', scene);
  tableNode.parent = world;
  tableNode.position.set(-7, 0, 13.5);
  tableNode.rotation.y = 0.3;
  autopsyTable(scene, mats, tableNode);
  tableNode.getChildMeshes().forEach(m => casters.push(m as Mesh));

  // macas encostadas na parede oeste
  for (let i = 0; i < 2; i++) {
    const g = new TransformNode('gurneyM' + i, scene);
    g.parent = world;
    g.position.set(-11.6, 0, 10 + i * 2.4);
    g.rotation.y = Math.PI / 2 + rand(-0.06, 0.06);
    gurney(scene, mats, g, i === 0);
    g.getChildMeshes().forEach(m => casters.push(m as Mesh));
  }

  // cadeira de rodas encostada perto da porta
  const wc = new TransformNode('wcM', scene);
  wc.parent = world;
  wc.position.set(-3.2, 0, 10.2);
  wc.rotation.y = -0.8;
  wheelchair(scene, mats, wc);
  wc.getChildMeshes().forEach(m => casters.push(m as Mesh));

  // suporte de soro caido + em pe
  const iv1 = new TransformNode('ivM1', scene);
  iv1.parent = world; iv1.position.set(-5.6, 0, 14.8);
  ivStand(scene, mats, iv1, false);
  const iv2 = new TransformNode('ivM2', scene);
  iv2.parent = world; iv2.position.set(-8.6, 0.16, 12.2); iv2.rotation.y = 1.1;
  ivStand(scene, mats, iv2, true);
  iv1.getChildMeshes().concat(iv2.getChildMeshes()).forEach(m => casters.push(m as Mesh));

  // papelada espalhada
  papers(scene, mats, world, 14, { x: -6, z: 13, r: 3.2 });

  // pia de autofia
  addBox('sink', 0.7, 0.9, 0.55, -2.6, 0.45, 18.9, mats.steel, true, true);

  // luminaria com defeito: tubo emissivo + luz real gerenciada por distancia
  const fix = new TransformNode('morgueFix', scene);
  fix.parent = world; fix.position.set(-7, WALL_H - 0.04, 13);
  const { tube } = fluorescentFixture(scene, mats, fix, 1.4);
  ctx.fluorescentTubes.push(tube);
  const l = new PointLight('morgueL', new Vector3(-7, WALL_H - 0.3, 13), scene);
  l.falloffType = Light.FALLOFF_STANDARD;
  l.diffuse = new Color3(0.7, 0.8, 0.66);
  l.range = 14;
  l.setEnabled(false);
  ctx.fluorescentLights.push(l);
  ctx.managedLights.push({ light: l, radius: 12, baseIntensity: 7, priority: 1 });
}

function buildWard(
  scene: Scene, world: TransformNode, mats: Mats, addBox: AddBox, casters: Mesh[], ctx: RoomCtx,
): void {
  roomShell(scene, world, mats, addBox, ctx, 1.8, 11.6, 26, 38, 'x0');

  // camas do hospicio: 3 de um lado, 2 do outro, todas com tiras de contencao
  const bedDefs: Array<[number, number, number]> = [
    [3.2, 28.2, 0.04], [3.2, 31.6, -0.03], [3.2, 35.2, 0.05],
    [9.8, 29.5, Math.PI + 0.05], [9.8, 34, Math.PI - 0.04],
  ];
  bedDefs.forEach(([x, z, r], i) => {
    const node = new TransformNode('bedW' + i, scene);
    node.parent = world;
    node.position.set(x, 0, z);
    node.rotation.y = r;
    hospitalBed(scene, mats, node, true);
    node.getChildMeshes().forEach(m => casters.push(m as Mesh));
  });

  // cadeira de visitas tombada
  const ch1 = new TransformNode('chW1', scene);
  ch1.parent = world; ch1.position.set(6.5, 0.21, 30); ch1.rotation.set(Math.PI / 2, 0.6, 0);
  chair(scene, mats, ch1);
  const ch2 = new TransformNode('chW2', scene);
  ch2.parent = world; ch2.position.set(7.6, 0, 33.4); ch2.rotation.y = -2.2;
  chair(scene, mats, ch2);
  ch1.getChildMeshes().concat(ch2.getChildMeshes()).forEach(m => casters.push(m as Mesh));

  // cadeira de rodas no canto
  const wc = new TransformNode('wcW', scene);
  wc.parent = world; wc.position.set(10.6, 0, 36.8); wc.rotation.y = 2.4;
  wheelchair(scene, mats, wc);
  wc.getChildMeshes().forEach(m => casters.push(m as Mesh));

  // maca no meio do quarto
  const g = new TransformNode('gurneyW', scene);
  g.parent = world; g.position.set(6.6, 0, 36.5); g.rotation.y = 0.5;
  gurney(scene, mats, g, false);
  g.getChildMeshes().forEach(m => casters.push(m as Mesh));

  // soro ao lado da cama
  const iv = new TransformNode('ivW', scene);
  iv.parent = world; iv.position.set(4.3, 0, 34.2);
  ivStand(scene, mats, iv, false);
  iv.getChildMeshes().forEach(m => casters.push(m as Mesh));

  // papéis e pranchetas
  papers(scene, mats, world, 10, { x: 6.8, z: 32, r: 3 });

  // janelas sujas (emissao fraca azulada noturna) na parede leste
  const glassMat = new StandardMaterial('nightGlass', scene);
  glassMat.emissiveColor = new Color3(0.10, 0.13, 0.20);
  glassMat.disableLighting = true;
  for (const z of [29, 35]) {
    const win = MeshBuilder.CreatePlane('win' + z, { width: 1.6, height: 1.3 }, scene);
    win.position.set(11.48, 1.9, z);
    win.rotation.y = -Math.PI / 2;
    win.material = glassMat;
    win.parent = world;
    // caixilho
    addBox('winFrameH' + z, 0.06, 0.06, 1.7, 11.5, 1.9, z, mats.wood, false);
    addBox('winFrameV' + z, 0.06, 1.4, 0.06, 11.5, 1.9, z, mats.wood, false);
  }

  // luminaria do quarto: tubo emissivo + luz real gerenciada por distancia
  const fix = new TransformNode('wardFix', scene);
  fix.parent = world; fix.position.set(6.6, WALL_H - 0.04, 32);
  const { tube } = fluorescentFixture(scene, mats, fix, 1.4);
  ctx.fluorescentTubes.push(tube);
  const l = new PointLight('wardL', new Vector3(6.6, WALL_H - 0.3, 32), scene);
  l.falloffType = Light.FALLOFF_STANDARD;
  l.diffuse = new Color3(0.72, 0.8, 0.68);
  l.range = 13;
  l.setEnabled(false);
  ctx.fluorescentLights.push(l);
  ctx.managedLights.push({ light: l, radius: 11, baseIntensity: 6, priority: 1 });
}

function rand(a: number, b: number): number { return a + Math.random() * (b - a); }
