import * as THREE from 'three';
import type { PhoneColor, PhoneSpec } from '../../shared/types';
import { flashTexture, grainNormalMap, lensCoatingRadialTexture, lensCoatingTexture } from './textures';

/**
 * Physically based materials for the procedural phones.
 *
 *  - Static materials (glass, lens internals, gaskets) are module singletons.
 *  - Colour-dependent materials are created once per phone model and their
 *    colours are animated towards the selected PhoneColor (see tickMaterials).
 */

// ---------------------------------------------------------------------------
// Static
// ---------------------------------------------------------------------------

let staticMats: ReturnType<typeof makeStatic> | null = null;
export function staticMaterials() {
  if (!staticMats) staticMats = makeStatic();
  return staticMats;
}

function makeStatic() {
  const frontGlass = new THREE.MeshPhysicalMaterial({
    name: 'front-glass',
    color: '#050506',
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    ior: 1.52,
    specularIntensity: 1,
    envMapIntensity: 1.3,
  });
  const screenOff = new THREE.MeshPhysicalMaterial({
    name: 'screen-off',
    color: '#000000',
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.3,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const island = new THREE.MeshPhysicalMaterial({
    name: 'dynamic-island',
    color: '#000000',
    roughness: 0.18,
    clearcoat: 0.6,
    clearcoatRoughness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const frontCam = new THREE.MeshPhysicalMaterial({
    name: 'front-cam',
    color: '#0a0c14',
    roughness: 0.08,
    iridescence: 0.6,
    iridescenceIOR: 1.6,
    clearcoat: 1,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
  });
  const seam = new THREE.MeshStandardMaterial({ name: 'gasket', color: '#0c0c0d', roughness: 0.6, metalness: 0 });
  const blackHole = new THREE.MeshStandardMaterial({ name: 'hole', color: '#020202', roughness: 0.95, metalness: 0 });
  const portInner = new THREE.MeshStandardMaterial({ name: 'port-tongue', color: '#2a2a2c', roughness: 0.55, metalness: 0.3 });
  const earpiece = new THREE.MeshStandardMaterial({ name: 'earpiece', color: '#151517', roughness: 0.8 });
  const screw = new THREE.MeshPhysicalMaterial({ name: 'screw', color: '#8a8b8f', roughness: 0.3, metalness: 1 });

  // --- camera ---
  const coverGlass = new THREE.MeshPhysicalMaterial({
    name: 'sapphire',
    color: '#000000',
    roughness: 0.02,
    metalness: 0,
    ior: 1.77,
    specularIntensity: 1,
    iridescence: 0,
    iridescenceIOR: 1.35,
    iridescenceThicknessMinimum: 180,
    iridescenceThicknessMaximum: 520,
    envMapIntensity: 0.08,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lensBlack = new THREE.MeshStandardMaterial({ name: 'lens-black', color: '#030304', roughness: 0.7, metalness: 0 });
  const lensBarrel = new THREE.MeshPhysicalMaterial({
    name: 'lens-barrel',
    color: '#141518',
    roughness: 0.32,
    metalness: 0.8,
    clearcoat: 0.3,
  });
  const lensElement = new THREE.MeshPhysicalMaterial({
    name: 'lens-element',
    color: '#ffffff',
    map: lensCoatingTexture(),
    roughness: 0.04,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0,
    iridescence: 0,
    iridescenceIOR: 1.8,
    iridescenceThicknessMinimum: 260,
    iridescenceThicknessMaximum: 640,
    envMapIntensity: 0.05,
  });
  const lensElementSquare = lensElement.clone();
  lensElementSquare.map = lensCoatingRadialTexture();
  const flash = new THREE.MeshPhysicalMaterial({
    name: 'flash',
    color: '#ffffff',
    map: flashTexture(),
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.8,
    clearcoatRoughness: 0.15,
    sheen: 0.4,
    sheenColor: new THREE.Color('#fff4d6'),
    emissive: new THREE.Color('#2a2410'),
    emissiveIntensity: 0.25,
  });
  const flashRim = new THREE.MeshPhysicalMaterial({ name: 'flash-rim', color: '#1a1a1c', roughness: 0.35, metalness: 0.2, clearcoat: 0.5 });
  const lidar = new THREE.MeshPhysicalMaterial({
    name: 'lidar',
    color: '#060608',
    roughness: 0.08,
    clearcoat: 1,
    iridescence: 0.8,
    iridescenceIOR: 1.5,
    iridescenceThicknessMinimum: 300,
    iridescenceThicknessMaximum: 500,
  });
  return {
    frontGlass,
    screenOff,
    island,
    frontCam,
    seam,
    blackHole,
    portInner,
    earpiece,
    screw,
    coverGlass,
    lensBlack,
    lensBarrel,
    lensElement,
    lensElementSquare,
    flash,
    flashRim,
    lidar,
  };
}

// ---------------------------------------------------------------------------
// Colour dependent
// ---------------------------------------------------------------------------

export interface FinishParams {
  frameRoughness: number;
  frameMetalness: number;
  frameClearcoat: number;
  backRoughness: number;
  backMetalness: number;
  backClearcoat: number;
  backClearcoatRoughness: number;
  backSheen: number;
}

export function finishParams(finish: PhoneColor['finish']): FinishParams {
  switch (finish) {
    case 'anodized-aluminum':
      // Bead-blasted anodised aluminium: metallic, satin.
      return {
        frameRoughness: 0.3,
        frameMetalness: 1,
        frameClearcoat: 0,
        backRoughness: 0.36,
        backMetalness: 0.82,
        backClearcoat: 0.18,
        backClearcoatRoughness: 0.3,
        backSheen: 0,
      };
    case 'titanium':
      // Frosted glass back + brushed titanium frame.
      return {
        frameRoughness: 0.24,
        frameMetalness: 1,
        frameClearcoat: 0,
        backRoughness: 0.38,
        backMetalness: 0,
        backClearcoat: 0.85,
        backClearcoatRoughness: 0.11,
        backSheen: 0.25,
      };
    case 'glass-gloss':
      return {
        frameRoughness: 0.18,
        frameMetalness: 1,
        frameClearcoat: 0.3,
        backRoughness: 0.06,
        backMetalness: 0,
        backClearcoat: 1,
        backClearcoatRoughness: 0.03,
        backSheen: 0,
      };
    case 'glass-matte':
    default:
      // Colour-infused frosted glass: soft diffuse body under a glossy top layer.
      return {
        frameRoughness: 0.26,
        frameMetalness: 1,
        frameClearcoat: 0,
        backRoughness: 0.42,
        backMetalness: 0,
        backClearcoat: 0.8,
        backClearcoatRoughness: 0.13,
        backSheen: 0.3,
      };
  }
}

export interface PhoneMaterials {
  frame: THREE.MeshPhysicalMaterial;
  /** Polished metal (lens rings, button edges). */
  polished: THREE.MeshPhysicalMaterial;
  back: THREE.MeshPhysicalMaterial;
  /** Glass inlay on unibody backs / glossy raised camera islands. */
  backGlass: THREE.MeshPhysicalMaterial;
  /** Material for the camera module top. */
  module: THREE.MeshPhysicalMaterial;
  cameraControl: THREE.MeshPhysicalMaterial;
  plateauMetal: THREE.MeshPhysicalMaterial;
  dispose(): void;
}

/** Linear-space target colours for a PhoneColor. */
export function colorTargets(c: PhoneColor) {
  const frame = new THREE.Color(c.frameHex ?? c.hex);
  const back = new THREE.Color(c.hex);
  // Unibody aluminium backs: glass inlay is a touch lighter / less saturated.
  const inlay = back.clone().multiplyScalar(c.finish === 'anodized-aluminum' ? 0.8 : 1);
  return { frame, back, inlay };
}

export function createPhoneMaterials(spec: PhoneSpec, color: PhoneColor, frameMaps?: { map: THREE.Texture; rm: THREE.Texture }): PhoneMaterials {
  const f = finishParams(color.finish);
  const t = colorTargets(color);
  const grain = grainNormalMap();
  const frame = new THREE.MeshPhysicalMaterial({
    name: 'frame',
    color: t.frame,
    metalness: 1,
    roughness: frameMaps ? 1 : f.frameRoughness,
    clearcoat: f.frameClearcoat,
    clearcoatRoughness: 0.12,
    anisotropy: 0.45,
    anisotropyRotation: Math.PI / 2,
    envMapIntensity: 1.0,
  });
  if (frameMaps) {
    frame.map = frameMaps.map;
    frame.roughnessMap = frameMaps.rm;
    frame.metalnessMap = frameMaps.rm;
  }
  const polished = new THREE.MeshPhysicalMaterial({
    name: 'polished',
    color: t.frame,
    metalness: 1,
    roughness: 0.12,
    clearcoat: 0.6,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.2,
  });
  const isAlu = color.finish === 'anodized-aluminum';
  const back = new THREE.MeshPhysicalMaterial({
    name: 'back',
    color: t.back,
    metalness: f.backMetalness,
    roughness: f.backRoughness,
    clearcoat: f.backClearcoat,
    clearcoatRoughness: f.backClearcoatRoughness,
    sheen: f.backSheen,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#ffffff'),
    ior: 1.5,
    specularIntensity: 1,
    envMapIntensity: isAlu ? 1.3 : 1.15,
    normalMap: grain,
    normalScale: new THREE.Vector2(isAlu ? 0.05 : 0.03, isAlu ? 0.05 : 0.03),
  });
  const backGlass = new THREE.MeshPhysicalMaterial({
    name: 'back-glass',
    color: t.inlay,
    metalness: 0,
    roughness: isAlu ? 0.3 : 0.07,
    clearcoat: 1,
    clearcoatRoughness: isAlu ? 0.06 : 0.03,
    ior: 1.5,
    specularIntensity: 1,
    envMapIntensity: 1.2,
    sheen: 0,
    sheenColor: new THREE.Color('#ffffff'),
  });
  if (isAlu && spec.camera.kind === 'plateau-full' && !spec.foldable) {
    // Glass charging window below the plateau, shaded analytically inside the
    // back material (no overlay mesh -> no z-fighting / aliased outline).
    applyBackInlay(back, inlayRect(spec), backGlass.color);
  }
  const plateauMetal = new THREE.MeshPhysicalMaterial({
    name: 'plateau',
    color: t.frame,
    metalness: 0.5,
    roughness: f.frameRoughness + 0.14,
    clearcoat: f.frameClearcoat,
    clearcoatRoughness: 0.2,
    normalMap: grain,
    normalScale: new THREE.Vector2(0.03, 0.03),
    envMapIntensity: 1.15,
  });
  const module = spec.camera.kind === 'plateau-full' ? (isAlu ? back : plateauMetal) : backGlass;
  plateauMetal.anisotropy = 0;
  const cameraControl = new THREE.MeshPhysicalMaterial({
    name: 'camera-control',
    color: '#0d0e10',
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    iridescence: 0.3,
    envMapIntensity: 1.4,
  });
  return {
    frame,
    polished,
    back,
    backGlass,
    module,
    cameraControl,
    plateauMetal,
    dispose() {
      frame.dispose();
      polished.dispose();
      back.dispose();
      backGlass.dispose();
      cameraControl.dispose();
      plateauMetal.dispose();
    },
  };
}

/** Animate colour-dependent materials towards a PhoneColor. Returns true while still moving. */
export function tickMaterials(m: PhoneMaterials, color: PhoneColor, k: number) {
  const t = colorTargets(color);
  let moving = false;
  const step = (c: THREE.Color, target: THREE.Color) => {
    const d = Math.abs(c.r - target.r) + Math.abs(c.g - target.g) + Math.abs(c.b - target.b);
    if (d < 0.0005) {
      c.copy(target);
      return;
    }
    c.lerp(target, k);
    moving = true;
  };
  step(m.frame.color, t.frame);
  step(m.polished.color, t.frame);
  step(m.back.color, t.back);
  step(m.backGlass.color, t.inlay);
  step(m.plateauMetal.color, t.frame);
  return moving;
}

// ---------------------------------------------------------------------------
// Unibody back: glass inlay (charging window)
// ---------------------------------------------------------------------------

export interface InlayRect {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  radius: number;
  /** Back plane z (fragments at or below this z + epsilon are on the back face). */
  z0: number;
}

/** Rounded rectangle of the glass window on unibody backs (world mm). */
export function inlayRect(spec: PhoneSpec): InlayRect {
  const e = Math.min(spec.edgeRadiusMm, spec.depthMm * 0.42);
  const margin = e + 2.4;
  const top = spec.heightMm / 2 - (spec.camera.y + spec.camera.height) - 3.2;
  const bottom = -spec.heightMm / 2 + margin;
  const w = spec.widthMm - 2 * margin;
  return {
    cx: 0,
    cy: (top + bottom) / 2,
    halfW: w / 2,
    halfH: (top - bottom) / 2,
    radius: Math.max(2, spec.cornerRadiusMm - margin),
    z0: -spec.depthMm / 2,
  };
}

/**
 * Patch a MeshPhysicalMaterial so a rounded-rect region of the back face
 * renders as frosted glass under a glossy clearcoat, separated from the metal
 * by a thin, analytically anti-aliased gasket line.
 */
function applyBackInlay(mat: THREE.MeshPhysicalMaterial, r: InlayRect, glassColor: THREE.Color) {
  const uniforms = {
    uInlayCenter: { value: new THREE.Vector2(r.cx, r.cy) },
    uInlayHalf: { value: new THREE.Vector2(r.halfW, r.halfH) },
    uInlayRadius: { value: r.radius },
    uInlayZ: { value: r.z0 + 0.02 },
    uInlayColor: { value: glassColor },
    uInlayRough: { value: 0.3 },
    uInlayCC: { value: 1.0 },
    uInlayCCR: { value: 0.05 },
    uSeam: { value: 0.16 },
    uChamfer: { value: 0.7 },
  };
  mat.userData.inlay = uniforms;
  mat.customProgramCacheKey = () => 'phone-back-inlay';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vObjPos;
uniform vec2 uInlayCenter;
uniform vec2 uInlayHalf;
uniform float uInlayRadius;
uniform float uInlayZ;
uniform vec3 uInlayColor;
uniform float uInlayRough;
uniform float uInlayCC;
uniform float uInlayCCR;
uniform float uSeam;
uniform float uChamfer;
float inlaySdf(vec2 p) {
  vec2 q = abs(p) - uInlayHalf + uInlayRadius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uInlayRadius;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float inlayOnBack = step(vObjPos.z, uInlayZ);
vec2 inlayQ = abs(vObjPos.xy - uInlayCenter) - uInlayHalf + uInlayRadius;
float inlaySd = length(max(inlayQ, 0.0)) + min(max(inlayQ.x, inlayQ.y), 0.0) - uInlayRadius;
float inlayAA = max(fwidth(inlaySd), 1e-4);
float inlay = inlayOnBack * (1.0 - smoothstep(-inlayAA, inlayAA, inlaySd));
// thin gasket just outside the glass, coverage-weighted so it never aliases
float inlayHalfSeam = uSeam * 0.5;
float inlaySeam = inlayOnBack * (1.0 - smoothstep(max(inlayHalfSeam - inlayAA, 0.0), inlayHalfSeam + inlayAA, abs(inlaySd - inlayHalfSeam)));
inlaySeam *= clamp(uSeam / inlayAA, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, uInlayColor, inlay);
diffuseColor.rgb *= 1.0 - 0.55 * inlaySeam;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, uInlayRough, inlay);
roughnessFactor = mix(roughnessFactor, 0.6, inlaySeam);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.0, max(inlay, inlaySeam));`,
      )
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>
// Polished chamfer rolling off the glass edge: tilt the normal outwards in a
// thin band inside the window so the edge catches the studio lights.
{
  float chamferT = inlayOnBack * clamp((inlaySd + uChamfer) / uChamfer, 0.0, 1.0) * step(inlaySd, 0.0);
  if (chamferT > 0.0) {
    vec2 eps = vec2(0.02, 0.0);
    vec2 gq = vObjPos.xy - uInlayCenter;
    vec2 g = vec2(inlaySdf(gq + eps.xy) - inlaySdf(gq - eps.xy), inlaySdf(gq + eps.yx) - inlaySdf(gq - eps.yx));
    g = normalize(g + 1e-6);
    // object-space XY -> view space via screen-space derivatives
    vec3 dPx = dFdx(-vViewPosition);
    vec3 dPy = dFdy(-vViewPosition);
    vec2 dOx = dFdx(vObjPos.xy);
    vec2 dOy = dFdy(vObjPos.xy);
    float det = dOx.x * dOy.y - dOx.y * dOy.x;
    if (abs(det) > 1e-12) {
      vec3 vX = (dPx * dOy.y - dPy * dOx.y) / det;
      vec3 vY = (dPy * dOx.x - dPx * dOy.x) / det;
      vec3 gv = normalize(vX * g.x + vY * g.y);
      // fade out when the chamfer is under ~3 px wide (prevents dashed, aliased highlights)
      float chamferPx = uChamfer / inlayAA;
      float a = chamferT * chamferT * 0.65 * clamp((chamferPx - 1.5) / 2.0, 0.0, 1.0);
      normal = normalize(normal * cos(a) + gv * sin(a));
      #ifdef USE_CLEARCOAT
      clearcoatNormal = normalize(clearcoatNormal * cos(a) + gv * sin(a));
      #endif
    }
  }
}`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat = mix(material.clearcoat, uInlayCC, inlay) * (1.0 - inlaySeam);
material.clearcoatRoughness = mix(material.clearcoatRoughness, uInlayCCR, inlay);
#endif`,
      );
  };
}
