import { Scene, PBRMaterial, StandardMaterial, Color3, Texture } from '@babylonjs/core';
import type { SurfaceTextures } from './assets';
import * as T from './textures';

export interface Mats {
  tileUpper: PBRMaterial;   // azulejo (metade alta da parede)
  wallLower: PBRMaterial;   // tinta verde descascando (metade baixa)
  concrete: PBRMaterial;
  floor: PBRMaterial;
  ceiling: PBRMaterial;
  rust: PBRMaterial;
  rustDark: PBRMaterial;
  wood: PBRMaterial;
  cloth: PBRMaterial;
  sheet: PBRMaterial;
  paper: PBRMaterial;
  door: PBRMaterial;
  doorMetal: PBRMaterial;
  glassDim: PBRMaterial;
  blackPlastic: PBRMaterial;
  leather: PBRMaterial;
  steel: PBRMaterial;
  ivBag: PBRMaterial;
  emissiveTube: StandardMaterial;
  emergencyLamp: StandardMaterial;
  darkness: PBRMaterial;
}

export function buildMaterials(scene: Scene, textures: SurfaceTextures = {}): Mats {
  const tileTex = textures.tex_tile ?? T.tileTexture(scene);
  tileTex.uScale = 6; tileTex.vScale = 1.6;
  const lowerTex = textures.tex_wall_peeling ?? T.wallLowerTexture(scene);
  lowerTex.uScale = 6; lowerTex.vScale = 1.6;
  const concTex = textures.tex_concrete ?? T.concreteTexture(scene);
  const ceilingTex = textures.tex_ceiling ?? concTex;
  ceilingTex.uScale = 3; ceilingTex.vScale = 3;
  concTex.uScale = 3; concTex.vScale = 3;
  const floorTex = textures.tex_lino ?? T.floorTexture(scene);
  floorTex.uScale = 8; floorTex.vScale = 40;
  const rustTex = textures.tex_rust ?? T.rustTexture(scene);
  const rustDarkTex = textures.tex_rust ?? T.rustTexture(scene, '#3e3a38');
  const woodTex = T.woodTexture(scene);
  const clothTex = T.clothTexture(scene);
  const sheetTex = T.clothTexture(scene, '#9a9488');
  const paperTex = T.paperTexture(scene);

  const pbr = (name: string, albedo: Texture | null, rough = 0.9, metal = 0.0): PBRMaterial => {
    const m = new PBRMaterial(name, scene);
    m.albedoTexture = albedo;
    m.roughness = rough;
    m.metallic = metal;
    m.environmentIntensity = 0.25;
    // paredes/pisos: sem transparência de forma alguma. backFaceCulling
    // ligado evita "ver atraves" da face de tras ao encostar na caixa.
    m.backFaceCulling = true;
    m.transparencyMode = 0; // OPAQUE: nunca misturar
    if (!albedo) m.albedoColor = new Color3(0.5, 0.5, 0.5);
    return m;
  };

  const tube = new StandardMaterial('tube', scene);
  tube.emissiveColor = new Color3(0.85, 0.92, 0.8);
  tube.disableLighting = true;

  const red = new StandardMaterial('redLamp', scene);
  red.emissiveColor = new Color3(1, 0.05, 0.05);
  red.disableLighting = true;

  const darkness = pbr('darkness', null, 1);
  darkness.albedoColor = new Color3(0.02, 0.02, 0.02);

  const ivBag = pbr('ivBag', null, 0.3);
  ivBag.albedoColor = new Color3(0.75, 0.78, 0.72);
  ivBag.alpha = 0.75;

  return {
    tileUpper: pbr('tileUpper', tileTex, 0.55),
    wallLower: pbr('wallLower', lowerTex, 0.8),
    concrete: pbr('concrete', concTex, 0.95),
    floor: pbr('floor', floorTex, 0.75),
    ceiling: pbr('ceiling', ceilingTex, 0.98),
    rust: pbr('rust', rustTex, 0.75, 0.55),
    rustDark: pbr('rustDark', rustDarkTex, 0.8, 0.5),
    wood: pbr('wood', woodTex, 0.9),
    cloth: pbr('cloth', clothTex, 0.98),
    sheet: pbr('sheet', sheetTex, 1.0),
    paper: pbr('paper', paperTex, 0.95),
    door: pbr('door', woodTex, 0.85),
    doorMetal: pbr('doorMetal', rustDarkTex, 0.7, 0.6),
    glassDim: pbr('glassDim', null, 0.15),
    blackPlastic: pbr('blackPlastic', null, 0.6),
    leather: pbr('leather', null, 0.85),
    steel: pbr('steel', null, 0.35, 0.9),
    ivBag,
    emissiveTube: tube,
    emergencyLamp: red,
    darkness,
  };
}