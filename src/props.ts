import { Scene, Mesh, MeshBuilder, TransformNode, Vector3 } from '@babylonjs/core';
import type { Mats } from './materials';

// ---------------------------------------------------------------------------
// Props narrativos, tudo com primitivas. Cada funcao recebe scene/materiais
// e um node-pai para posicionamento.
// ---------------------------------------------------------------------------

let matIndex = 0;
function merge(group: Mesh[], name: string, parent: TransformNode, castShadow?: (m: Mesh) => void): Mesh {
  const m = Mesh.MergeMeshes(group, true, true, undefined, false, false)!;
  m.name = name + '_' + matIndex++;
  m.parent = parent;
  if (castShadow) castShadow(m);
  return m;
}

const box = (w: number, h: number, d: number): Mesh => MeshBuilder.CreateBox('b', { width: w, height: h, depth: d });
const cyl = (d: number, h: number, tess = 10): Mesh => MeshBuilder.CreateCylinder('c', { diameter: d, height: h, tessellation: tess });
const tube = (d: number, path: Vector3[], r = 0.02): Mesh =>
  MeshBuilder.CreateTube('t', { path, radius: r, tessellation: 8 });

function at(m: Mesh, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Mesh {
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

/**
 * Colisor invisivel de um prop (box solido, "bater e parar"). Parentado ao
 * root do prop, herda posicao/rotacao. Sem colisao o jogador atravessava cama/
 * cadeira/maca/soro (props procedurais nao tinham collider, so os GLB).
 * IMPORTANTE: parenta ao root ANTES de setar a posicao local; se parentar
 * depois, o Babylon reinterpreta a posicao mundial e o colisor desloca.
 */
function addPropCollider(scene: Scene, root: TransformNode, w: number, h: number, d: number, y = h / 2): Mesh {
  const col = MeshBuilder.CreateBox('propCol', { width: w, height: h, depth: d }, scene);
  // AXIS-ALIGNED: o colisor NAO e parentado ao root (que pode estar rotacionado
  // no node pai). Box rotacionada fazia a ellipsoid da camera escorregar pela
  // diagonal e "atravessar" o prop (limitacao do algoritmo de colisao nativo).
  // Em vez disso, posicionamos o colisor na posicao mundial do root sem
  // herdar rotacao -- AABB alinhada aos eixos colide de forma confiavel,
  // igual as paredes (addBox). A posicao world do root ja esta definida
  // (world.ts posiciona o node antes de chamar a funcao do prop).
  const p = root.getAbsolutePosition();
  col.position.set(p.x, p.y + y, p.z);
  col.isVisible = false;
  col.checkCollisions = true;
  // CRITICO: colisores invisiveis sao pulados pelo render (nao vao para
  // activeMeshes), entao o worldMatrixFromCache NUNCA e atualizado e a
  // colisao testa contra a matrix identity (origem do mundo) -- o prop
  // "some" da colisao. computeWorldMatrix(true) forca o cache certo.
  col.computeWorldMatrix(true);
  return col;
}

// --- Cadeira de rodas detalhada ---------------------------------------------
export function wheelchair(scene: Scene, mats: Mats, parent: TransformNode): void {
  const root = new TransformNode('wheelchair', scene);
  root.parent = parent;

  // rodas grandes com aro
  for (const side of [-1, 1]) {
    const wheelParts: Mesh[] = [];
    const rim = MeshBuilder.CreateTorus('rim', { diameter: 0.6, thickness: 0.03, tessellation: 20 }, scene);
    const hand = MeshBuilder.CreateTorus('hand', { diameter: 0.52, thickness: 0.02, tessellation: 20 }, scene);
    hand.position.z = side * 0.05;
    wheelParts.push(rim, hand);
    for (let i = 0; i < 8; i++) {
      const spoke = cyl(0.012, 0.56, 6);
      spoke.rotation.x = Math.PI / 2;
      spoke.rotation.y = (i / 8) * Math.PI;
      // spoke no plano da roda: rotacionar em torno do eixo Z local
      spoke.rotation.set(0, 0, (i / 8) * Math.PI);
      wheelParts.push(spoke);
    }
    const hub = cyl(0.08, 0.06, 10);
    hub.rotation.x = Math.PI / 2;
    wheelParts.push(hub);
    const w = merge(wheelParts, 'wheel', root);
    w.rotation.y = Math.PI / 2;
    w.position.set(side * 0.31, 0.32, 0);
  }
  // rodinhas dianteiras
  for (const side of [-1, 1]) {
    const caster = cyl(0.14, 0.04, 12);
    caster.rotation.x = Math.PI / 2;
    caster.position.set(side * 0.2, 0.08, 0.42);
    caster.parent = root;
    const fork = box(0.02, 0.14, 0.02);
    at(fork, side * 0.2, 0.16, 0.42);
    fork.parent = root;
  }
  // estrutura tubular
  const frame: Mesh[] = [];
  for (const side of [-1, 1]) {
    const s = side * 0.26;
    frame.push(tube(0.03, [new Vector3(s, 0.3, 0.35), new Vector3(s, 0.55, 0.38), new Vector3(s, 0.55, -0.28), new Vector3(s, 1.0, -0.32)], 0.016)); // quadro lateral
    frame.push(at(cyl(0.025, 0.5, 8), s + side * 0.045, 0.78, 0.05, 0, 0, Math.PI / 2)); // apoio de braco
    frame.push(at(box(0.02, 0.35, 0.02), s + side * 0.045, 0.62, -0.18)); // apoio braco vert.
    frame.push(tube(0.025, [new Vector3(s, 1.0, -0.32), new Vector3(s, 1.06, -0.44)], 0.014)); //aca alca
  }
  frame.push(at(cyl(0.02, 0.5, 8), 0, 0.35, 0.3, 0, 0, Math.PI / 2)); // eixo
  frame.push(tube(0.02, [new Vector3(-0.26, 0.45, 0.38), new Vector3(0.26, 0.38, 0.42)], 0.012)); // apoio pes cruz
  frame.push(at(box(0.34, 0.02, 0.16), 0, 0.38, 0.42, -0.25)); // descansa pe
  merge(frame, 'wcFrame', root);

  // assento e encosto de couro rasgado
  const cush: Mesh[] = [at(box(0.48, 0.05, 0.44), 0, 0.56, 0.05)];
  cush.push(at(box(0.46, 0.5, 0.05), 0, 0.85, -0.3, -0.08));
  merge(cush, 'wcCushion', root);
  root.getChildMeshes().forEach(m => {
    if (m.name.startsWith('wcFrame') || m.name.startsWith('wheel')) (m as Mesh).material = mats.rust;
    else if (m.name.startsWith('wcCushion')) (m as Mesh).material = mats.leather;
    else (m as Mesh).material = mats.blackPlastic;
  });
  // colisor: cadeira de rodas. Aumentadoalem do visual (~0.65x1.0x0.95) para
  // garantir colisao: colisores menores que ~2x o raio da ellipsoid camera
  // (0.15) falhavam no algoritmo de colisao (prop "atratravessavel").
  addPropCollider(scene, root, 0.95, 1.0, 1.15, 0.5);
}

// --- Maca hospitalar com rodinhas -------------------------------------------
export function gurney(scene: Scene, mats: Mats, parent: TransformNode, withSheet = false): void {
  const root = new TransformNode('gurney', scene);
  root.parent = parent;
  const frame: Mesh[] = [];
  frame.push(at(box(0.7, 0.06, 1.9), 0, 0.85, 0)); // tabuleiro
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    frame.push(at(cyl(0.03, 0.75, 8), sx * 0.3, 0.45, sz * 0.85)); // pernas
  }
  frame.push(at(cyl(0.025, 0.6, 8), 0, 0.25, 0.85, 0, 0, Math.PI / 2));
  frame.push(at(cyl(0.025, 0.6, 8), 0, 0.25, -0.85, 0, 0, Math.PI / 2));
  // grades laterais rebaixadas
  frame.push(at(cyl(0.018, 1.6, 6), 0.38, 1.05, 0, Math.PI / 2, 0, 0));
  frame.push(at(cyl(0.018, 1.6, 6), -0.38, 1.05, 0, Math.PI / 2, 0, 0));
  const fr = merge(frame, 'gurneyFrame', root);
  fr.material = mats.rust;

  const wheels: Mesh[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = cyl(0.12, 0.04, 10);
    w.rotation.z = Math.PI / 2;
    wheels.push(at(w, sx * 0.3, 0.07, sz * 0.85));
  }
  const wh = merge(wheels, 'gurneyWheels', root);
  wh.material = mats.blackPlastic;

  const mattress = at(box(0.66, 0.09, 1.86), 0, 0.93, 0);
  mattress.parent = root;
  mattress.material = mats.cloth;

  if (withSheet) addBodySheet(scene, root, 0, 0.97, 0, 1.9, mats);

  root.getChildMeshes().forEach(m => {
    m.receiveShadows = true;
  });
  // colisor: maca ~0.75 x 1.05 x 1.95
  addPropCollider(scene, root, 0.75, 1.05, 1.95, 0.52);
}

// --- Pano cobrindo um corpo (sem gore: silhueta sob o tecido) ---------------
function addBodySheet(scene: Scene, parent: TransformNode, x: number, y: number, z: number, length: number, mats: Mats): void {
  const root = new TransformNode('sheet', scene);
  root.parent = parent;
  root.position.set(x, y, z);
  // volume do corpo: caixa achatada com deformacao de "bump" via escala
  const bump = MeshBuilder.CreateSphere('bump', { diameter: 1, segments: 10 }, scene);
  bump.scaling.set(0.42, 0.16, length * 0.45);
  bump.position.z = -length * 0.1;
  // cabeca
  const head = MeshBuilder.CreateSphere('head', { diameter: 0.24, segments: 8 }, scene);
  head.position.set(0, 0.02, length * 0.42);
  const lump = Mesh.MergeMeshes([bump, head], true, true)!;
  // pano por cima levemente maior
  const sheetMesh = MeshBuilder.CreateSphere('sheetTop', { diameter: 1, segments: 12 }, scene);
  sheetMesh.scaling.set(0.52, 0.24, length * 0.55);
  sheetMesh.position.z = -length * 0.1;
  const sheetHead = MeshBuilder.CreateSphere('sheetHead', { diameter: 0.32, segments: 8 }, scene);
  sheetHead.position.set(0, 0.03, length * 0.42);
  const cloth = Mesh.MergeMeshes([sheetMesh, sheetHead], true, true)!;
  lump.parent = root;
  lump.material = mats.darkness;
  cloth.parent = root;
  cloth.material = mats.sheet;
  // lateral do lencol caindo
  const drape = at(box(0.62, 0.22, length * 0.95), 0, -0.1, -length * 0.02);
  drape.parent = root;
  drape.material = mats.sheet;
  root.getChildMeshes().forEach(m => { m.receiveShadows = true; });
}

// --- Cama enferrujada do hospicio com tiras de contencao ---------------------
export function hospitalBed(scene: Scene, mats: Mats, parent: TransformNode, straps: boolean): void {
  const root = new TransformNode('bed', scene);
  root.parent = parent;
  const frame: Mesh[] = [];
  // estrutura
  frame.push(at(box(1.0, 0.08, 2.1), 0, 0.5, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    frame.push(at(cyl(0.05, 0.5, 8), sx * 0.46, 0.25, sz * 1.0));
    frame.push(at(cyl(0.04, 0.55, 8), sx * 0.46, 0.85, sz * 1.0)); // postes
  }
  // cabeceira e peiteira
  frame.push(at(cyl(0.03, 0.92, 8), 0, 1.1, -1.0, 0, 0, Math.PI / 2));
  frame.push(at(cyl(0.03, 0.92, 8), 0, 0.95, 1.0, 0, 0, Math.PI / 2));
  for (let i = 0; i < 4; i++) frame.push(at(cyl(0.02, 0.55, 6), -0.36 + i * 0.24, 0.83, -1.0));
  const fr = merge(frame, 'bedFrame', root);
  fr.material = mats.rust;

  const mattress = at(box(0.92, 0.14, 2.0), 0, 0.62, 0);
  mattress.parent = root;
  mattress.material = mats.cloth;

  // travesseiro sujo
  const pillow = MeshBuilder.CreateSphere('pillow', { diameter: 1, segments: 8 }, scene);
  pillow.scaling.set(0.55, 0.12, 0.32);
  pillow.position.set(0, 0.74, -0.75);
  pillow.rotation.y = 0.2;
  pillow.parent = root;
  pillow.material = mats.sheet;

  if (straps) {
    // tiras de contenção de couro atravessando a cama
    const strapParts: Mesh[] = [];
    for (const z of [-0.55, 0, 0.55]) {
      strapParts.push(at(box(1.06, 0.045, 0.09), 0, 0.71, z));
      strapParts.push(at(box(0.05, 0.2, 0.09), -0.53, 0.62, z));
      strapParts.push(at(box(0.05, 0.2, 0.09), 0.53, 0.62, z));
      // fivelas
      strapParts.push(at(box(0.08, 0.06, 0.02), 0.1, 0.74, z));
    }
    // uma tira solta pendurada
    strapParts.push(at(box(0.09, 0.02, 0.5), 0.4, 0.5, 0.8, 0.4, 0.3, 0));
    const st = merge(strapParts, 'straps', root);
    st.material = mats.leather;
  }
  root.getChildMeshes().forEach(m => { m.receiveShadows = true; });
  // colisor: cama ~1.05 x 1.15 x 2.15
  addPropCollider(scene, root, 1.05, 1.15, 2.15, 0.57);
}

// --- Gaveta de camara fria entreaberta ---------------------------------------
export function coldDrawer(scene: Scene, mats: Mats, parent: TransformNode, openAmount: number): void {
  const root = new TransformNode('drawer', scene);
  root.parent = parent;
  // caixa da gaveta (desliza para -z, em direcao a sala)
  const drawer = new TransformNode('drawerSlide', scene);
  drawer.parent = root;
  drawer.position.z = -openAmount;
  const body: Mesh[] = [
    at(box(0.86, 0.03, 1.7), 0, -0.2, 0),      // fundo
    at(box(0.03, 0.36, 1.7), -0.42, 0, 0),     // laterais
    at(box(0.03, 0.36, 1.7), 0.42, 0, 0),
    at(box(0.86, 0.36, 0.03), 0, 0, -0.84),    // fundo interno
  ];
  const b = merge(body, 'drawerBody', drawer);
  b.material = mats.rustDark;
  // frente com puxador
  const front: Mesh[] = [
    at(box(0.9, 0.42, 0.04), 0, 0, 0.87),
    at(cyl(0.025, 0.3, 8), 0, 0.05, 0.92, 0, 0, Math.PI / 2),
  ];
  const f = merge(front, 'drawerFront', drawer);
  f.material = mats.rust;
  // saco corporal dentro (sugestao, sem gore: forma sob cover escuro fosco)
  const sack = MeshBuilder.CreateSphere('sack', { diameter: 1, segments: 8 }, scene);
  sack.scaling.set(0.6, 0.28, 1.5);
  sack.position.set(rand(-0.06, 0.06), -0.05, rand(-0.1, 0.2));
  sack.parent = drawer;
  sack.material = mats.darkness;
}

function rand(a: number, b: number): number { return a + Math.random() * (b - a); }

// --- Mesa de autofia ----------------------------------------------------------
export function autopsyTable(scene: Scene, mats: Mats, parent: TransformNode): void {
  const root = new TransformNode('autopsy', scene);
  root.parent = parent;
  const top = at(box(0.9, 0.06, 2.2), 0, 0.9, 0);
  top.parent = root;
  top.material = mats.steel;
  // calha central
  const gutter = at(box(0.5, 0.02, 1.9), 0, 0.935, 0);
  gutter.parent = root;
  gutter.material = mats.rustDark;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = at(cyl(0.06, 0.88, 8), sx * 0.38, 0.44, sz * 0.95);
    leg.parent = root;
    leg.material = mats.steel;
  }
  // corpo coberto com lençol, formato sugestivo, sem gore explicito
  const bodyParts: Mesh[] = [];
  const torso = MeshBuilder.CreateSphere('torso', { diameter: 1, segments: 10 }, scene);
  torso.scaling.set(0.55, 0.22, 1.0);
  torso.position.set(0, 1.02, -0.2);
  const head = MeshBuilder.CreateSphere('head', { diameter: 0.26, segments: 8 }, scene);
  head.position.set(0, 1.0, 0.85);
  const legs = at(box(0.34, 0.14, 0.7), 0, 0.99, -0.95, 0.06);
  bodyParts.push(torso, head, legs);
  const body = merge(bodyParts, 'bodySheet', root);
  body.material = mats.sheet;
  root.getChildMeshes().forEach(m => { m.receiveShadows = true; });
  // colisor: mesa de autofia ~0.95 x 1.05 x 2.25
  addPropCollider(scene, root, 0.95, 1.05, 2.25, 0.52);
}

// --- Suporte de soro ----------------------------------------------------------
export function ivStand(scene: Scene, mats: Mats, parent: TransformNode, tipped = false): void {
  const root = new TransformNode('iv', scene);
  root.parent = parent;
  const pole: Mesh[] = [at(cyl(0.025, 1.8, 8), 0, 0.95, 0)];
  pole.push(at(cyl(0.02, 0.4, 6), 0, 1.82, 0, 0, 0, Math.PI / 2)); // cruzeta
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    pole.push(at(cyl(0.02, 0.3, 6), sx * 0.14, 0.05, sz * 0.14, 0.9, Math.atan2(sz, sx), 0)); // base 5 pontas
  }
  const p = merge(pole, 'ivPole', root);
  p.material = mats.steel;
  const bag = MeshBuilder.CreateSphere('bag', { diameter: 1, segments: 8 }, scene);
  bag.scaling.set(0.14, 0.22, 0.06);
  bag.position.set(0.17, 1.66, 0);
  bag.parent = root;
  bag.material = mats.ivBag;
  // mangueira
  const hose = tube(0.008, [
    new Vector3(0.17, 1.55, 0), new Vector3(0.2, 1.2, 0.05), new Vector3(0.12, 0.9, -0.02), new Vector3(0.15, 0.7, 0.08),
  ], 0.006);
  hose.parent = root;
  hose.material = mats.ivBag;
  if (tipped) root.rotation.z = Math.PI / 2 - 0.06;
  // colisor: o soro e um poste fino; colisao fina falhava contra a ellipsoid
  // da camera, entao usamos uma caixa maior na base (jogador tropeca na base).
  addPropCollider(scene, root, 0.7, 0.6, 0.7, 0.3);
}

// --- Cadeira de visita simples -------------------------------------------------
export function chair(scene: Scene, mats: Mats, parent: TransformNode): void {
  const root = new TransformNode('chair', scene);
  root.parent = parent;
  const wood: Mesh[] = [
    at(box(0.42, 0.04, 0.42), 0, 0.45, 0),
    at(box(0.42, 0.45, 0.04), 0, 0.72, -0.19),
  ];
  const w = merge(wood, 'chairWood', root);
  w.material = mats.wood;
  const legs: Mesh[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    legs.push(at(cyl(0.03, 0.45, 6), sx * 0.18, 0.22, sz * 0.18));
  }
  const l = merge(legs, 'chairLegs', root);
  l.material = mats.wood;
  root.getChildMeshes().forEach(m => { m.receiveShadows = true; });
  // colisor: cadeira. Aumentado do visual (~0.45x0.95x0.45) para garantir
  // colisao (colisores pequenos falhavam contra a ellipsoid da camera).
  addPropCollider(scene, root, 0.9, 1.0, 0.9, 0.5);
}

// --- Papel amassado no chao -----------------------------------------------------
export function papers(scene: Scene, mats: Mats, parent: TransformNode, count: number, area: { x: number; z: number; r: number }): void {
  const parts: Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const p = MeshBuilder.CreatePlane('paper', { size: rand(0.2, 0.3), width: 0.21, height: 0.29 }, scene);
    const x = area.x + rand(-area.r, area.r);
    const z = area.z + rand(-area.r, area.r);
    p.position.set(x, 0.012 + i * 0.002, z);
    p.rotation.x = Math.PI / 2;
    p.rotation.z = rand(0, Math.PI * 2);
    // amassados: inclinacao leve
    p.rotation.x += rand(-0.12, 0.12);
    parts.push(p);
  }
  const merged = merge(parts, 'papers', parent);
  merged.material = mats.paper;
  merged.receiveShadows = true;
}

// --- Luminaria fluorescente (corpo emissivo + slot para luz real) ---------------
export function fluorescentFixture(scene: Scene, mats: Mats, parent: TransformNode, length = 1.2): { tube: Mesh } {
  const root = new TransformNode('fixture', scene);
  root.parent = parent;
  const housing = at(box(0.24, 0.08, length + 0.1), 0, 0, 0);
  housing.parent = root;
  housing.material = mats.rustDark;
  const t = MeshBuilder.CreateBox('tube', { width: 0.16, height: 0.05, depth: length }, scene);
  t.position.y = -0.045;
  t.parent = root;
  t.material = mats.emissiveTube;
  return { tube: t };
}

// --- Luz de emergencia vermelha --------------------------------------------------
export function emergencyLight(scene: Scene, mats: Mats, parent: TransformNode): Mesh {
  const root = new TransformNode('emergency', scene);
  root.parent = parent;
  const cage = MeshBuilder.CreateSphere('cage', { diameter: 0.22, segments: 8, slice: 0.5 }, scene);
  cage.rotation.x = Math.PI;
  cage.parent = root;
  cage.material = mats.rustDark;
  const bulb = MeshBuilder.CreateSphere('bulb', { diameter: 0.12, segments: 8 }, scene);
  bulb.position.y = -0.05;
  bulb.parent = root;
  bulb.material = mats.emergencyLamp;
  return bulb;
}