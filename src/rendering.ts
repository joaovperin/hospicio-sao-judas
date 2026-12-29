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

// Preserva o BRDF do Babylon. As lâmpadas usam atenuação linear até
// o alcance e contribuição nula depois dele. O descarte vem antes dos
// cálculos de reflexão, sem mudar a quantidade de slots do shader.
export function optimizeLighting(scene: Scene, mats: Mats): void {
  if (!scene.getEngine().isWebGPU) return;
  const include = '#include<lightFragment>[0..maxSimultaneousLights]';
  if (!pbrPixelShaderWGSL.shader.includes(include)) return;
  ShaderStore.IncludesShadersStoreWGSL.hospitalLight = `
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
`;
  ShaderStore.ShadersStoreWGSL.hospitalPbrVertexShader = pbrVertexShaderWGSL.shader;
  ShaderStore.ShadersStoreWGSL.hospitalPbrPixelShader = pbrPixelShaderWGSL.shader.replace(
    include, '#include<hospitalLight>[0..maxSimultaneousLights]',
  );
  // Cena com EXP2 fixo. Em PBR o Babylon eleva a transmitância a 2,2.
  // Combinar os expoentes elimina a raiz da distância e duas potências.
  if (scene.fogMode === Scene.FOGMODE_EXP2 && !scene.getEngine().useExactSrgbConversions) {
    ShaderStore.ShadersStoreWGSL.hospitalPbrPixelShader =
      ShaderStore.ShadersStoreWGSL.hospitalPbrPixelShader.replace('#include<fogFragment>(color,finalColor)', `
#ifdef FOG
let fogDensity = uniforms.vFogInfos.w;
let fog = exp(-dot(fragmentInputs.vFogDistance,fragmentInputs.vFogDistance) * (fogDensity * fogDensity * LinearEncodePowerApprox));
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
  ShaderStore.IncludesShadersStoreWGSL.hospitalBakedLight =
    ShaderStore.IncludesShadersStoreWGSL.hospitalLight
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
    .replace('#define CUSTOM_FRAGMENT_DEFINITIONS', 'varying vBakedAmbient: vec3f;')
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
