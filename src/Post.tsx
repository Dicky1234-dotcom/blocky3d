// Post-processing chain, built imperatively so every pass exists before Remotion captures the frame.
//   scene -> [N8AO ambient occlusion] -> depth of field -> camera motion blur -> bloom + ACES + grade + vignette
//         -> chromatic aberration + film grain
// "preview" quality drops AO and anti-aliasing so the Studio stays responsive; "final" turns everything on.
import React, { useLayoutEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  BlendFunction, BloomEffect, ChromaticAberrationEffect, DepthOfFieldEffect, Effect, EffectAttribute, EffectComposer,
  EffectPass, FXAAEffect, NoiseEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";
import { CamState, FPS, V3, beatEnv, buildProg, cameraAt, clamp, focusAt, impactEnv, shotBounds } from "./timeline";

/** Everything the post chain needs to know about the camera and the music, as pure functions of t. */
export type Rig = {
  cam: (t: number, smooth: boolean) => CamState;
  focus: (t: number) => { target: V3; bokeh: number };
  /** [start, end] of the shot containing t (motion blur never samples across a cut) */
  bounds: (t: number) => [number, number];
  /** camera-blur strength (lower it for tracking shots that follow a moving subject) */
  blur: (t: number) => number;
  beat: (t: number) => number;
  impact: (t: number) => number;
  build: (t: number) => number;
};

export const DEMO_RIG: Rig = {
  cam: cameraAt,
  focus: focusAt,
  bounds: shotBounds,
  blur: (t) => {
    const [s0] = shotBounds(t);
    return s0 === 3 || s0 === 5 ? 0.35 : 1;
  },
  beat: beatEnv,
  impact: impactEnv,
  build: buildProg,
};

export type Quality = "preview" | "final";

// ------------------------------------------------------------ camera motion blur
// Reprojects each pixel with the camera from slightly before / after this frame and blurs along that
// screen-space path. One render per frame (no sub-frame re-renders), so it stays cheap on CPU renderers.
const MB_FRAG = /* glsl */ `
uniform mat4 invViewProj;
uniform mat4 prevViewProj;
uniform mat4 nextViewProj;
uniform float maxLen;
uniform float strength;
uniform int debugMode;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 world = invViewProj * ndc;
  world /= world.w;
  vec4 a = prevViewProj * world;
  vec4 b = nextViewProj * world;
  vec2 uvA = a.xy / a.w * 0.5 + 0.5;
  vec2 uvB = b.xy / b.w * 0.5 + 0.5;
  vec2 vel = (uvB - uvA) * strength;
  if (debugMode == 1) { outputColor = vec4(vec3(depth), 1.0); return; }
  if (debugMode == 2) { outputColor = vec4(abs(vel) * 40.0, 0.0, 1.0); return; }
  float len = length(vel);
  if (len < 0.0006) { outputColor = inputColor; return; }
  if (len > maxLen) vel *= maxLen / len;
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 14; i++) {
    float f = float(i) / 13.0 - 0.5;
    acc += texture2D(inputBuffer, uv + vel * f);
  }
  outputColor = acc / 14.0;
}`;

class CameraMotionBlurEffect extends Effect {
  constructor() {
    super("CameraMotionBlur", MB_FRAG, {
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, THREE.Uniform>([
        ["invViewProj", new THREE.Uniform(new THREE.Matrix4())],
        ["prevViewProj", new THREE.Uniform(new THREE.Matrix4())],
        ["nextViewProj", new THREE.Uniform(new THREE.Matrix4())],
        ["maxLen", new THREE.Uniform(0.06)],
        ["strength", new THREE.Uniform(1)],
        ["debugMode", new THREE.Uniform(0)],
      ]),
    });
  }
}

// ------------------------------------------------------------ colour grade
const GRADE_FRAG = /* glsl */ `
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float saturation;
uniform float contrast;
uniform float lift;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, saturation);
  c = (c - 0.18) * contrast + 0.18;
  vec3 tint = mix(shadowTint, highlightTint, smoothstep(0.05, 0.6, l));
  c = c * tint + lift * shadowTint * (1.0 - smoothstep(0.0, 0.25, l));
  outputColor = vec4(max(c, 0.0), inputColor.a);
}`;

class GradeEffect extends Effect {
  constructor() {
    super("Grade", GRADE_FRAG, {
      uniforms: new Map<string, THREE.Uniform>([
        ["shadowTint", new THREE.Uniform(new THREE.Color(0.86, 0.9, 1.12))], // cool violet shadows
        ["highlightTint", new THREE.Uniform(new THREE.Color(1.08, 1.0, 0.9))], // warm highlights
        ["saturation", new THREE.Uniform(1.18)],
        ["contrast", new THREE.Uniform(1.08)],
        ["lift", new THREE.Uniform(0.025)],
      ]),
    });
  }
}

// ------------------------------------------------------------ helpers

const viewProjAt = (t: number, aspect: number, cam: THREE.PerspectiveCamera, camFn: Rig["cam"]) => {
  const c = camFn(t, true);
  cam.aspect = aspect;
  cam.fov = c.fov;
  cam.near = 0.1;
  cam.far = 1000;
  cam.position.set(...c.pos);
  cam.lookAt(...c.target);
  cam.rotateZ(c.roll);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
};

export const Post: React.FC<{ t: number; quality: Quality; debug?: number; rig?: Rig }> = ({ t, quality, debug = 0, rig = DEMO_RIG }) => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const final = quality === "final";

  const fx = useMemo(() => {
    gl.toneMapping = THREE.NoToneMapping;
    const composer = new EffectComposer(gl, { multisampling: 0, frameBufferType: THREE.HalfFloatType });
    composer.addPass(new RenderPass(scene, camera));
    if (final) {
      const ao = new N8AOPostPass(scene, camera, size.width, size.height);
      Object.assign(ao.configuration, {
        aoRadius: 1.2, distanceFalloff: 1.0, intensity: 2.6, aoSamples: 16, denoiseSamples: 8, denoiseRadius: 10,
        halfRes: true, gammaCorrection: false, color: new THREE.Color(0.05, 0.02, 0.12),
      });
      composer.addPass(ao);
    }
    const dof = new DepthOfFieldEffect(camera, { focusDistance: 8, focusRange: 5, bokehScale: 2, resolutionScale: 0.5 });
    dof.target = new THREE.Vector3();
    composer.addPass(new EffectPass(camera, dof));
    const mb = new CameraMotionBlurEffect();
    composer.addPass(new EffectPass(camera, mb));
    const bloom = new BloomEffect({ intensity: 0.85, luminanceThreshold: 0.72, luminanceSmoothing: 0.25, mipmapBlur: true });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    const grade = new GradeEffect();
    const vignette = new VignetteEffect({ offset: 0.28, darkness: 0.6 });
    composer.addPass(new EffectPass(camera, bloom, tone, grade, vignette));
    // FXAA instead of MSAA: MSAA render targets produced fully black frames with this pass chain
    if (final) composer.addPass(new EffectPass(camera, new FXAAEffect()));
    const ca = new ChromaticAberrationEffect({ offset: new THREE.Vector2(), radialModulation: false, modulationOffset: 0 });
    const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
    grain.blendMode.opacity.value = 0.1;
    composer.addPass(new EffectPass(camera, ca, grain));
    return { composer, bloom, ca, dof, mb, helper: new THREE.PerspectiveCamera() };
  }, [gl, scene, camera, final, debug]);

  useLayoutEffect(() => fx.composer.setSize(size.width, size.height), [fx, size.width, size.height]);
  useLayoutEffect(() => () => fx.composer.dispose(), [fx]);

  // ---- per-frame parameters (pure functions of t)
  fx.bloom.intensity = 0.85 + 1.2 * rig.impact(t);
  const k = 0.0012 * rig.beat(t) + 0.009 * rig.impact(t) + 0.002 * rig.build(t);
  fx.ca.offset.set(k, k * 0.6);

  const f = rig.focus(t);
  fx.dof.target!.set(...f.target);
  fx.dof.bokehScale = f.bokeh;
  fx.dof.cocMaterial.focusRange = 4.5;

  // motion blur: 180-degree shutter, clamped so it never smears across a cut
  const aspect = size.width / size.height;
  const [s0, s1] = rig.bounds(t);
  const half = 0.5 / FPS / 2;
  const ta = Math.max(s0, t - half);
  const tb = Math.min(s1 - 1e-4, t + half);
  const u = fx.mb.uniforms;
  const cur = viewProjAt(t, aspect, fx.helper, rig.cam);
  (u.get("invViewProj")!.value as THREE.Matrix4).copy(cur).invert();
  (u.get("prevViewProj")!.value as THREE.Matrix4).copy(viewProjAt(ta, aspect, fx.helper, rig.cam));
  (u.get("nextViewProj")!.value as THREE.Matrix4).copy(viewProjAt(tb, aspect, fx.helper, rig.cam));
  u.get("debugMode")!.value = debug;
  // tracking shots follow a moving character, which camera-only blur would wrongly smear: keep it subtle there
  u.get("strength")!.value = rig.blur(t);
  u.get("maxLen")!.value = clamp(0.03 + 0.05 * rig.impact(t), 0, 0.08);

  useFrame(() => fx.composer.render(), 1);
  return null;
};
