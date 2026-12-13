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
    iridescence: 0.75,
    iridescenceIOR: 1.35,
    iridescenceThicknessMinimum: 180,
    iridescenceThicknessMaximum: 520,
    envMapIntensity: 0.75,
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
    clearcoat: 1,
    clearcoatRoughness: 0,
    iridescence: 1,
    iridescenceIOR: 1.8,
    iridescenceThicknessMinimum: 260,
    iridescenceThicknessMaximum: 640,
    envMapIntensity: 0.7,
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
      return {
        frameRoughness: 0.3,
        frameMetalness: 1,
        frameClearcoat: 0.35,
        backRoughness: 0.4,
        backMetalness: 0.55,
        backClearcoat: 0.25,
        backClearcoatRoughness: 0.35,
        backSheen: 0,
      };
    case 'titanium':
      return {
        frameRoughness: 0.2,
        frameMetalness: 1,
        frameClearcoat: 0.2,
        backRoughness: 0.4,
        backMetalness: 0,
        backClearcoat: 0.6,
        backClearcoatRoughness: 0.32,
        backSheen: 0.35,
      };
    case 'glass-gloss':
      return {
        frameRoughness: 0.18,
        frameMetalness: 1,
        frameClearcoat: 0.5,
        backRoughness: 0.06,
        backMetalness: 0,
        backClearcoat: 1,
        backClearcoatRoughness: 0.03,
        backSheen: 0,
      };
    case 'glass-matte':
    default:
      return {
        frameRoughness: 0.24,
        frameMetalness: 1,
        frameClearcoat: 0.45,
        backRoughness: 0.45,
        backMetalness: 0,
        backClearcoat: 0.55,
        backClearcoatRoughness: 0.38,
        backSheen: 0.35,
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
  const inlay = back.clone().multiplyScalar(c.finish === 'anodized-aluminum' ? 0.94 : 1);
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
    clearcoatRoughness: 0.18,
    anisotropy: 0.55,
    anisotropyRotation: 0,
    envMapIntensity: 1.15,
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
    normalMap: grain,
    normalScale: new THREE.Vector2(isAlu ? 0.06 : 0.035, isAlu ? 0.06 : 0.035),
  });
  const backGlass = new THREE.MeshPhysicalMaterial({
    name: 'back-glass',
    color: t.inlay,
    metalness: 0,
    roughness: isAlu ? 0.46 : 0.07,
    clearcoat: isAlu ? 0.25 : 1,
    clearcoatRoughness: isAlu ? 0.4 : 0.03,
    ior: 1.5,
    specularIntensity: isAlu ? 0.55 : 1,
    sheen: 0,
    sheenColor: new THREE.Color('#ffffff'),
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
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
