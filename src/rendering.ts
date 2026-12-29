import { AbstractMesh, Camera, Frustum, HemisphericLight, Mesh, PBRMaterial, RenderTargetTexture, Scene, ShaderLanguage,
  ShaderStore, ShadowGenerator, Vector3, VertexBuffer } from '@babylonjs/core';
import { pbrPixelShaderWGSL } from '@babylonjs/core/ShadersWGSL/pbr.fragment';
import { pbrVertexShaderWGSL } from '@babylonjs/core/ShadersWGSL/pbr.vertex';
import { lightFragmentWGSL } from '@babylonjs/core/ShadersWGSL/ShadersInclude/lightFragment';
import { behindWall } from './world';
import type { Mats } from './materials';

/** Na arquitetura plana a normal é constante por face. A difusa hemisférica
 * também é constante. Guardar em RGB linear, antes do albedo e do ACES. */
export function bakeAmbient(mesh: Mesh, hemi: HemisphericLight): Float32Array {
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind)!;
  const matrix = mesh.computeWorldMatrix(true).clone().invert().transpose();
  const direction = hemi.direction.normalizeToNew();
  const normal = Vector3.Zero();
  const sky = hemi.diffuse.scale(hemi.getScaledIntensity());
  const ground = hemi.groundColor.scale(hemi.intensity);
  const result = new Float32Array(normals.length);
  for (let i = 0; i < normals.length; i += 3) {
    Vector3.TransformNormalFromFloatsToRef(normals[i], normals[i + 1], normals[i + 2], matrix, normal);
    const t = Math.max(1e-7, Math.min(1, 0.5 + 0.5 * Vector3.Dot(normal.normalize(), direction)));
    result[i] = ground.r + (sky.r - ground.r) * t;
    result[i + 1] = ground.g + (sky.g - ground.g) * t;
    result[i + 2] = ground.b + (sky.b - ground.b) * t;
  }
  return result;
}

/** A variante escalar pressupõe normal de face e refletância sem tintura. */
export function canBakeDielectric(mat: PBRMaterial): boolean {
  return mat.brdf.useSmithVisibilityHeightCorrelated && mat.metallic === 0 && !mat.metallicTexture && !mat.bumpTexture &&
    !mat.metallicReflectanceTexture && !mat.reflectanceTexture && !mat.enableSpecularAntiAliasing &&
    mat.metallicReflectanceColor.equalsFloats(1, 1, 1) && !mat.clearCoat.isEnabled &&
    !mat.iridescence.isEnabled && !mat.anisotropy.isEnabled && !mat.detailMap.isEnabled;
}

// Caminho direto para as lâmpadas pontuais sem sombra desta cena. Usar
// H = (V + L) / |V + L| e |V + L|² = 2 + 2 V·L evita formar e normalizar H.
// Evitar cancelamento quando V ≈ -L e preservar a precisão do pico GGX
// em superfícies polidas. Nos dois casos usar a meia direção original.
const pointLight = `
{
  let delta = light{X}.vLightData.xyz - fragmentInputs.vPositionW;
  let radiance = light{X}.vLightDiffuse.rgb;
  let range = light{X}.vLightFalloff.x;
  let nDelta = dot(normalW, delta);
  let d2 = dot(delta, delta);
  if (any(radiance != vec3f(0.0)) && nDelta > 0.0 && d2 < range * range) {
    let invD = inverseSqrt(d2);
    let rawNL = nDelta * invD;
    let nl = saturateEps(rawNL);
    let vh2 = saturate(0.5 + 0.5 * dot(viewDirectionW, delta) * invD);
    var vh: f32;
    var nh: f32;
    if (vh2 < 0.001 || roughness < 0.2) {
      let halfDir = normalize(viewDirectionW + delta * invD);
      vh = saturate(dot(viewDirectionW, halfDir));
      nh = saturateEps(dot(normalW, halfDir));
    } else {
      let invVH = inverseSqrt(vh2);
      vh = vh2 * invVH;
      nh = saturateEps((NdotVUnclamped + rawNL) * 0.5 * invVH);
    }
    let lightDistance = sqrt(d2);
    let r = adjustRoughnessFromLightProperties(roughness, light{X}.vLightSpecular.a, lightDistance);
    let slope = convertRoughnessToAverageSlope(r);
    let weight = (1.0 - lightDistance / range) * nl;
    // GGX e Smith correlacionado têm o mesmo fator de rugosidade.
    // Combinar os denominadores evita uma divisão por luz e fragmento.
    let a2 = slope * slope;
    let d = nh * nh * (a2 - 1.0) + 1.0;
    let vis = nl * sqrt(NdotV * (NdotV - a2 * NdotV) + a2) + NdotV * sqrt(nl * (nl - a2 * nl) + a2);
    let spec = (0.5 * a2) / (PI * d * d * vis);
#ifdef HOSPITAL_NEUTRAL
    let F = fresnelSchlickGGX(vh, clearcoatOut.specularEnvironmentR0.r, specularEnvironmentR90.r);
#else
    let F = fresnelSchlickGGXVec3(vh, clearcoatOut.specularEnvironmentR0, specularEnvironmentR90);
#endif
    diffuseBase += radiance * (diffuseBRDF_Burley(nl, NdotV, vh, r) * weight);
    specularBase += radiance * (F * (spec * weight));
    aggShadow += 1.0;
    numLights += 1.0;
  }
}`;

// Preserva o BRDF do Babylon. As lâmpadas usam atenuação linear até
// o alcance e contribuição nula depois dele. O descarte vem antes dos
// cálculos de reflexão, sem mudar a quantidade de slots do shader.
export function optimizeLighting(scene: Scene, mats: Mats): void {
  if (!scene.getEngine().isWebGPU) return;
  const include = '#include<lightFragment>[0..maxSimultaneousLights]';
  if (!pbrPixelShaderWGSL.shader.includes(include)) return;
  const includes = ShaderStore.IncludesShadersStoreWGSL;
  includes.hospitalLight = `
#if defined(POINTLIGHT{X}) && defined(LIGHT_FALLOFF_STANDARD{X}) && defined(HOSPITAL_DIRECT) && !defined(SHADOW{X}) && !defined(PROJECTEDLIGHTTEXTURE{X})
${pointLight}
#else
#if defined(POINTLIGHT{X}) && defined(LIGHT_FALLOFF_STANDARD{X})
let delta{X} = light{X}.vLightData.xyz - fragmentInputs.vPositionW;
if (any(light{X}.vLightDiffuse.rgb != vec3f(0.0)) && dot(normalW, delta{X}) > 0.0 &&
    dot(delta{X}, delta{X}) < light{X}.vLightFalloff.x * light{X}.vLightFalloff.x) {
#elif defined(SPOTLIGHT{X}) && defined(LIGHT_FALLOFF_STANDARD{X})
let ray{X} = fragmentInputs.vPositionW - light{X}.vLightData.xyz;
if (any(light{X}.vLightDiffuse.rgb != vec3f(0.0)) && dot(normalW, ray{X}) < 0.0 &&
    dot(ray{X}, ray{X}) < light{X}.vLightFalloff.x * light{X}.vLightFalloff.x &&
    dot(ray{X}, light{X}.vLightDirection.xyz) >= length(ray{X}) * light{X}.vLightDirection.w) {
#else
{
#endif
${lightFragmentWGSL.shader}
}
#endif
`;
  ShaderStore.ShadersStoreWGSL.hospitalPbrVertexShader = pbrVertexShaderWGSL.shader;
  ShaderStore.ShadersStoreWGSL.hospitalPbrPixelShader = pbrPixelShaderWGSL.shader.replace(include, `
#if defined(BRDF_V_HEIGHT_CORRELATED) && defined(SPECULARTERM) && !defined(SPECULARAA)
#if !defined(CLEARCOAT) && !defined(SHEEN) && !defined(IRIDESCENCE) && !defined(ANISOTROPIC)
#if !defined(SS_TRANSLUCENCY) && !defined(LIGHTMAP) && !defined(CUSTOMUSERLIGHTING) && !defined(SHADOWONLY)
#define HOSPITAL_DIRECT
#endif
#endif
#endif
#include<hospitalLight>[0..maxSimultaneousLights]
`);
  // Cena com EXP2 fixo. Em PBR o Babylon eleva a transmitância a 2,2.
  // Combinar os expoentes elimina a raiz da distância e duas potências.
  if (scene.fogMode === Scene.FOGMODE_EXP2 && !scene.getEngine().useExactSrgbConversions) {
    ShaderStore.ShadersStoreWGSL.hospitalPbrPixelShader =
      ShaderStore.ShadersStoreWGSL.hospitalPbrPixelShader.replace('#include<fogFragment>(color,finalColor)', `
#ifdef FOG
let fogDensity = uniforms.vFogInfos.w;
let fogOffset = scene.vEyePosition.xyz - fragmentInputs.vPositionW;
let fog = exp(-dot(fogOffset, fogOffset) * (fogDensity * fogDensity * LinearEncodePowerApprox));
finalColor = vec4f(mix(uniforms.vFogColor,finalColor.rgb,fog), finalColor.a);
#endif
`);
  }
  for (const mat of scene.materials) {
    if (mat instanceof PBRMaterial && mat.shaderLanguage === ShaderLanguage.WGSL) {
      mat.customShaderNameResolve = () => 'hospitalPbr';
    }
  }
  const hemi = scene.getLightByName('hemi');
  const ambient = 'computeHemisphericDiffuseLighting(preInfo,diffuse{X}.rgb,light{X}.vLightGround)';
  if (!(hemi instanceof HemisphericLight) || !lightFragmentWGSL.shader.includes(ambient) ||
      !pbrVertexShaderWGSL.shader.includes('#define CUSTOM_VERTEX_DEFINITIONS') ||
      !pbrVertexShaderWGSL.shader.includes('#define CUSTOM_VERTEX_MAIN_END') ||
      !pbrPixelShaderWGSL.shader.includes('#define CUSTOM_FRAGMENT_DEFINITIONS')) return;
  const shaders = ShaderStore.ShadersStoreWGSL;
  // Para dielétricos neutros, F0 e F90 são iguais nos três canais.
  // A cor da luz entra depois do cálculo escalar de Fresnel, GGX e Smith.
  const specular = 'computeSpecularLighting(preInfo,normalW,clearcoatOut.specularEnvironmentR0,specularEnvironmentR90,AARoughnessFactors.x,diffuse{X}.rgb)';
  includes.hospitalBakedLight = includes.hospitalLight
    .replace(ambient, 'fragmentInputs.vBakedAmbient')
    .replace(specular, `diffuse{X}.rgb * (
      fresnelSchlickGGX(preInfo.VdotH,clearcoatOut.specularEnvironmentR0.r,specularEnvironmentR90.r) *
      normalDistributionFunction_TrowbridgeReitzGGX(saturateEps(dot(normalW,preInfo.H)),convertRoughnessToAverageSlope(preInfo.roughness)) *
      smithVisibility_GGXCorrelated(preInfo.NdotL,preInfo.NdotV,convertRoughnessToAverageSlope(preInfo.roughness)) *
      preInfo.attenuation * preInfo.NdotL)`);
  shaders.hospitalBakedVertexShader = pbrVertexShaderWGSL.shader
    .replace('#define CUSTOM_VERTEX_DEFINITIONS', 'attribute bakedAmbient: vec3f;\nvarying vBakedAmbient: vec3f;')
    .replace('#define CUSTOM_VERTEX_MAIN_END', 'vertexOutputs.vBakedAmbient = vertexInputs.bakedAmbient;');
  shaders.hospitalBakedPixelShader = shaders.hospitalPbrPixelShader
    .replace('#define CUSTOM_FRAGMENT_DEFINITIONS', '#define HOSPITAL_NEUTRAL\nvarying vBakedAmbient: vec3f;')
    .replace('#include<hospitalLight>', '#include<hospitalBakedLight>');
  for (const mat of [mats.tileUpper, mats.wallLower, mats.floor, mats.ceiling, mats.concrete]) {
    if (mat.shaderLanguage !== ShaderLanguage.WGSL || !canBakeDielectric(mat)) continue;
    const surfaces = scene.meshes.filter(m => m.material === mat);
    if (!surfaces.every((m): m is Mesh => m instanceof Mesh && !m.skeleton &&
        !m.morphTargetManager && m.isVerticesDataPresent(VertexBuffer.NormalKind))) continue;
    for (const surface of surfaces) {
      surface.setVerticesData('bakedAmbient', bakeAmbient(surface, hemi), false, 3);
    }
    mat.customShaderNameResolve = (_name, _uniforms, _buffers, _samplers, _defines, attributes) => {
      attributes?.push('bakedAmbient');
      return 'hospitalBaked';
    };
  }
}

/** O mapa de sombras tem seu próprio campo de visão, menor que o da câmera. */
export function cullShadowCasters(shadows: ShadowGenerator): void {
  const map = shadows.getShadowMap();
  if (!map) return;
  const planes = Frustum.GetPlanes(shadows.getTransformMatrix());
  const visible: AbstractMesh[] = [];
  map.getCustomRenderList = (_face, casters, count) => {
    if (!casters) return null;
    Frustum.GetPlanesToRef(shadows.getTransformMatrix(), planes);
    const eye = shadows.getLight().getAbsolutePosition();
    visible.length = 0;
    for (let i = 0; i < count; i++) {
      const mesh = casters[i];
      if (!mesh.isInFrustum(planes)) continue;
      const box = mesh.getBoundingInfo().boundingBox;
      if (!behindWall(eye, box.minimumWorld, box.maximumWorld)) visible.push(mesh);
    }
    return visible;
  };
}

/** A lanterna é fixa em relação à câmera. Depois do aquecimento, reusar
 * profundidade e blur somente enquanto a cena de sombras for estática. */
export function cacheFlashlightShadows(shadows: ShadowGenerator, camera: Camera): void {
  const map = shadows.getShadowMap();
  if (!map) return;
  const scene = camera.getScene();
  const light = shadows.getLight();
  const casters = map.renderList?.slice() ?? [];
  const view = camera.getViewMatrix().clone();
  const projection = camera.getProjectionMatrix().clone();
  map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  const observer = scene.onBeforeRenderTargetsRenderObservable.add(() => {
    if (!light.intensity) return;
    const list = map.renderList;
    if (scene.activeCamera !== camera || light.parent !== camera || !list || list.length !== casters.length ||
        casters.some((m, i) => m !== list[i] || !m.isWorldMatrixFrozen || m.skeleton || m.morphTargetManager ||
          m.hasInstances || m.hasThinInstances || !m.isEnabled() || !m.isVisible || m.visibility !== 1)) {
      map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
      scene.onBeforeRenderTargetsRenderObservable.remove(observer);
      return;
    }
    const currentView = camera.getViewMatrix();
    const currentProjection = camera.getProjectionMatrix();
    if (view.equals(currentView) && projection.equals(currentProjection)) return;
    view.copyFrom(currentView);
    projection.copyFrom(currentProjection);
    map.resetRefreshCounter();
  });
}
