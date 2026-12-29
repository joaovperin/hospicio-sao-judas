import {
  BlurPostProcess, Camera, Constants,
  ExtractHighlightsPostProcess, FxaaPostProcess, PostProcess, ShaderLanguage,
  ShaderStore, Texture, Vector2,
} from '@babylonjs/core';
import '@babylonjs/core/ShadersWGSL/ShadersInclude/imageProcessingDeclaration';
import '@babylonjs/core/ShadersWGSL/ShadersInclude/imageProcessingFunctions';
import '@babylonjs/core/ShadersWGSL/ShadersInclude/helperFunctions';
import '@babylonjs/core/ShadersWGSL/fxaa.vertex';
import { fxaaPixelShaderWGSL } from '@babylonjs/core/ShadersWGSL/fxaa.fragment';

// Combina o bloom, a transformação de cor do Babylon e o grão na ordem
// original, sem duas viagens extras de ida e volta a texturas HDR de tela cheia.
ShaderStore.ShadersStoreWGSL.hospitalGradePixelShader = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
var original: texture_2d<f32>;
uniform seed: f32;
#include<imageProcessingDeclaration>
#include<helperFunctions>
#include<imageProcessingFunctions>
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let scene = textureLoad(original, vec2i(input.position.xy), 0);
  let bloom = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV, 0.0).rgb;
  let hdr = max(scene.rgb + 0.45 * bloom, vec3f(0.0));
  let rgb = applyImageProcessing(vec4f(hdr, scene.a)).rgb;
  let noise = dither(input.vUV * uniforms.seed, 14.0);
  let weight = 0.5 - 0.5 * cos(getLuminance(rgb) * PI * 2.0);
  fragmentOutputs.color = vec4f(max(rgb + vec3f(noise * weight), vec3f(0.0)), scene.a);
}`;

// O deslocamento de canais é constante na tela (intensidade radial zero).
ShaderStore.ShadersStoreWGSL.hospitalFringePixelShader = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
uniform shift: vec2f;
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let r = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV - uniforms.shift, 0.0);
  let g = textureLoad(textureSampler, vec2i(input.position.xy), 0);
  let b = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV + uniforms.shift, 0.0);
#ifdef FXAA_LUMA
  let rgb = vec3f(r.r, g.g, b.b);
  fragmentOutputs.color = vec4f(rgb, dot(rgb, vec3f(0.2126, 0.7152, 0.0722)));
#else
  fragmentOutputs.color = vec4f(r.r, g.g, b.b, clamp(r.a + g.a + b.a, 0.0, 1.0));
#endif
}`;

// Na tela opaca podemos transportar uma estimativa da luminância no alfa.
// Dois blocos 2x2 cobrem o centro e os quatro vizinhos do teste do FXAA.
// Só encerrar cedo quando o contraste for inequivocamente baixo. Cada
// luminância pode diferir em 1/255 (arredondamento do RGB e do alfa).
// A folga inclui a interpolação. Bordas seguem o shader original com RGB.
const flatRegion = `
  rgbyM.a = 1.0;
  let offset = 0.5 * uniforms.texelSize;
  let a = textureGather(3, textureSampler, textureSamplerSampler, input.vUV - offset);
  let b = textureGather(3, textureSampler, textureSamplerSampler, input.vUV + offset);
  let low = min(a, b);
  let high = max(a, b);
  let lo = min(min(low.x, low.y), min(low.z, low.w));
  let hi = max(max(high.x, high.y), max(high.z, high.w));
  if (hi - lo + 0.016 < max(fxaaQualityEdgeThresholdMin, (hi - 0.008) * fxaaQualityEdgeThreshold)) {
    fragmentOutputs.color = rgbyM;
    return fragmentOutputs;
  }
`;

function prepareOpaqueFxaa(shader: string): boolean {
  const center = 'var lumaM: f32=FxaaLuma(rgbyM);';
  const filtered = 'fragmentOutputs.color=textureSampleLevel(textureSampler,textureSamplerSampler,posM,0.0);';
  if (!shader.includes(center) || !shader.includes(filtered) ||
      !shader.includes('vec3f(0.2126,0.7152,0.0722)')) return false;
  ShaderStore.ShadersStoreWGSL.hospitalFxaaPixelShader = shader
    .replace(center, flatRegion + center)
    .replaceAll(filtered, filtered + 'fragmentOutputs.color.a=1.0;');
  return true;
}

export function createWebGpuPipeline(camera: Camera) {
  const scene = camera.getScene();
  const engine = scene.getEngine();
  const config = scene.imageProcessingConfiguration;
  config.applyByPostProcess = true;
  const samplingMode = Texture.BILINEAR_SAMPLINGMODE;
  const half = { camera, engine, size: 0.5, samplingMode, textureType: Constants.TEXTURETYPE_HALF_FLOAT };
  const highlights = new ExtractHighlightsPostProcess('highlights', { ...half, size: 1 });
  highlights.threshold = 0.55;
  highlights._exposure = config.exposure;
  const blurX = new BlurPostProcess('bloomX', new Vector2(1, 0), 24, half);
  const blurY = new BlurPostProcess('bloomY', new Vector2(0, 1), 24, half);
  const grade = new PostProcess('grade', 'hospitalGrade', {
    ...half,
    shaderLanguage: ShaderLanguage.WGSL,
    uniforms: ['seed', 'exposureLinear', 'contrast', 'vInverseScreenSize', 'vignetteSettings1', 'vignetteSettings2'],
    samplers: ['original'],
    defines: ['#define TONEMAPPING 2', '#define EXPOSURE', '#define CONTRAST',
      '#define VIGNETTE', '#define VIGNETTEBLENDMODEMULTIPLY'],
  });
  // O Babylon associa cada alvo à entrada do passe. Após bloomX ler os
  // destaques, bloomY pode sobrescrevê-los. O HDR original continua separado.
  grade.shareOutputWith(blurX);
  grade.onApply = effect => {
    config.bind(effect);
    effect.setTextureFromPostProcess('original', highlights);
    effect.setFloat('seed', Math.random() + 1);
  };
  // Após o ACES a imagem está no intervalo de saída do monitor.
  const useLuma = scene.clearColor.a === 1 && prepareOpaqueFxaa(fxaaPixelShaderWGSL.shader);
  const fringe = new PostProcess('fringe', 'hospitalFringe', {
    camera, engine, size: 1, samplingMode, shaderLanguage: ShaderLanguage.WGSL, uniforms: ['shift'],
    defines: useLuma ? '#define FXAA_LUMA' : undefined,
  });
  const offset = 14 * 0.707 * 0.3;
  fringe.onApply = effect => effect.setFloat2('shift', offset / fringe.width, offset * 0.5 / fringe.height);
  const fxaa = useLuma ? new PostProcess('fxaa', 'hospitalFxaa', {
    camera, engine, size: 1, samplingMode, shaderLanguage: ShaderLanguage.WGSL,
    vertexUrl: 'fxaa', uniforms: ['texelSize'],
  }) : new FxaaPostProcess('fxaa', 1, camera, samplingMode);
  if (useLuma) fxaa.onApply = effect => effect.setFloat2('texelSize', fxaa.texelSize.x, fxaa.texelSize.y);
  const passes = [blurX, blurY, grade, fringe, fxaa];
  for (const pass of passes) pass.autoClear = false;
  return {
    dispose() {
      for (const pass of [highlights, ...passes]) pass.dispose(camera);
      config.applyByPostProcess = false;
    },
  };
}
