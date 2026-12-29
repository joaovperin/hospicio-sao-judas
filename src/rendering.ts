import { AbstractMesh, Frustum, PBRMaterial, Scene, ShaderLanguage, ShaderStore, ShadowGenerator } from '@babylonjs/core';
import { pbrPixelShaderWGSL } from '@babylonjs/core/ShadersWGSL/pbr.fragment';
import { pbrVertexShaderWGSL } from '@babylonjs/core/ShadersWGSL/pbr.vertex';
import { lightFragmentWGSL } from '@babylonjs/core/ShadersWGSL/ShadersInclude/lightFragment';
import { behindWall } from './world';

// Preserva o BRDF do Babylon. As lâmpadas usam atenuação linear até
// o alcance e contribuição nula depois dele. O descarte vem antes dos
// cálculos de reflexão, sem mudar a quantidade de slots do shader.
export function optimizeLighting(scene: Scene): void {
  if (!scene.getEngine().isWebGPU) return;
  const include = '#include<lightFragment>[0..maxSimultaneousLights]';
  if (!pbrPixelShaderWGSL.shader.includes(include)) return;
  ShaderStore.IncludesShadersStoreWGSL.hospitalLight = `
#if defined(POINTLIGHT{X}) && defined(LIGHT_FALLOFF_STANDARD{X})
let delta{X} = light{X}.vLightData.xyz - fragmentInputs.vPositionW;
if (any(light{X}.vLightDiffuse.rgb != vec3f(0.0)) &&
    dot(delta{X}, delta{X}) < light{X}.vLightFalloff.x * light{X}.vLightFalloff.x) {
#elif defined(SPOTLIGHT{X}) && defined(LIGHT_FALLOFF_STANDARD{X})
let ray{X} = fragmentInputs.vPositionW - light{X}.vLightData.xyz;
if (any(light{X}.vLightDiffuse.rgb != vec3f(0.0)) &&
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
  for (const mat of scene.materials) {
    if (mat instanceof PBRMaterial && mat.shaderLanguage === ShaderLanguage.WGSL) {
      mat.customShaderNameResolve = () => 'hospitalPbr';
    }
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
