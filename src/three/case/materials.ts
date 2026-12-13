import * as THREE from 'three';
import type { CaseSpec } from '../../shared/types';

/**
 * Case materials derived from CaseSpec.style + CaseSpec.material.
 *
 * Transparency strategy (see CaseMesh docs):
 *  - clear / tinted / frosted shells use MeshPhysicalMaterial.transmission, so
 *    three.js renders them in its transmission pass: the OPAQUE scene (the
 *    phone) is rendered first into a transmission target and refracted through
 *    the shell. Only opaque objects show through transmissive ones.
 *  - The shell is a closed solid rendered FrontSide only, so the far wall never
 *    double-blends over the phone.
 *  - Artwork decals are `transparent` (alpha = see-through), depthWrite off,
 *    renderOrder 3 so they draw after the transmissive shell.
 */

export interface CaseMaterials {
  /** Side walls / bumper / lip. */
  rim: THREE.MeshPhysicalMaterial;
  /** Back plate. */
  back: THREE.MeshPhysicalMaterial;
  /** Camera lip, lanyard loops, slider (follows the rim). */
  trim: THREE.MeshPhysicalMaterial;
  /** Metal accents: lens rings, kickstand. */
  metal: THREE.MeshPhysicalMaterial;
  /** Magnet ring visible through clear backs. */
  magsafe: THREE.MeshPhysicalMaterial;
  /** Subtle embossed MagSafe ring on opaque backs. */
  emboss: THREE.MeshPhysicalMaterial;
  /** Stitching thread (leather). */
  thread: THREE.MeshPhysicalMaterial;
  /** Printed artwork layer on the back (map set by CaseMesh). */
  decal: THREE.MeshPhysicalMaterial;
  isClear: boolean;
  /** Back plate is see-through (clear case, or printed artwork whose alpha shows the phone). */
  seeThroughBack: boolean;
  all: THREE.Material[];
  dispose(): void;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function isClearCase(spec: CaseSpec) {
  const s = spec.style;
  if (s === 'clear' || s === 'tinted' || s === 'frosted') return true;
  return spec.material.opacity < 0.6 || spec.material.transmission > 0.5;
}

export function createCaseMaterials(spec: CaseSpec, surface?: THREE.Texture | null): CaseMaterials {
  const m = spec.material;
  const style = spec.style;
  const isClear = isClearCase(spec);
  const base = new THREE.Color(m.baseColor);
  const owned: THREE.Texture[] = [];

  const makeClear = (color: THREE.Color, frosted: boolean) => {
    const tinted = style === 'tinted' || color.getHSL({ h: 0, s: 0, l: 0 }).s > 0.25 || luminance(color) < 0.6;
    const mat = new THREE.MeshPhysicalMaterial({
      color: tinted ? color.clone().lerp(new THREE.Color('#ffffff'), 0.25) : new THREE.Color('#ffffff'),
      metalness: 0,
      roughness: frosted ? Math.max(0.42, m.roughness) : Math.min(0.08, Math.max(0.02, m.roughness)),
      transmission: clamp01(Math.max(m.transmission, 1 - m.opacity, frosted ? 0.85 : 0.92)),
      thickness: frosted ? 1.6 : 1.1,
      ior: 1.5,
      attenuationColor: tinted ? color.clone() : new THREE.Color('#f4f8fb'),
      attenuationDistance: tinted ? 4.5 : 60,
      specularIntensity: 1,
      clearcoat: frosted ? 0 : Math.max(0.6, m.clearcoat),
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.1,
      side: THREE.FrontSide,
    });
    if (frosted) {
      mat.sheen = 0.25;
      mat.sheenColor = new THREE.Color('#ffffff');
      mat.sheenRoughness = 0.8;
    }
    return mat;
  };

  const makeSolid = (color: THREE.Color) => {
    const leather = style === 'leather';
    const rugged = style === 'rugged';
    const silicone = style === 'solid' && m.roughness >= 0.45;
    const mat = new THREE.MeshPhysicalMaterial({
      color,
      metalness: clamp01(m.metalness),
      roughness: leather ? Math.max(0.42, m.roughness) : rugged ? Math.max(0.7, m.roughness) : clamp01(m.roughness || 0.6),
      clearcoat: leather ? Math.max(0.12, m.clearcoat) : m.clearcoat,
      clearcoatRoughness: 0.35,
      envMapIntensity: 1,
    });
    if (silicone || leather || rugged) {
      mat.sheen = leather ? 0.35 : silicone ? 0.55 : 0.25;
      mat.sheenColor = color.clone().lerp(new THREE.Color('#ffffff'), 0.45);
      mat.sheenRoughness = 0.75;
    }
    if (leather) {
      const n = leatherNormalMap();
      mat.normalMap = n;
      mat.normalScale = new THREE.Vector2(0.55, 0.55);
      mat.roughnessMap = leatherRoughnessMap();
    } else if (rugged) {
      mat.normalMap = grainNormalMap();
      mat.normalScale = new THREE.Vector2(0.35, 0.35);
    } else if (silicone) {
      mat.normalMap = grainNormalMap();
      mat.normalScale = new THREE.Vector2(0.08, 0.08);
    }
    return mat;
  };

  const makeChrome = (color: THREE.Color) =>
    new THREE.MeshPhysicalMaterial({
      color,
      metalness: 1,
      roughness: Math.min(0.2, Math.max(0.06, m.roughness * 0.5)),
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.25,
    });

  // Printed artwork: the artwork decal carries the colour and its alpha means
  // "see-through", so the back plate under it must be clear (shows the phone).
  const hasArt = !!spec.textures.back;

  // ---- back
  let back: THREE.MeshPhysicalMaterial;
  if (isClear) back = makeClear(base, style === 'frosted');
  else if (hasArt) back = makeClear(new THREE.Color('#f6f8fa'), false);
  else if (style === 'metallic' && m.metalness > 0.5) back = makeChrome(base);
  else back = makeSolid(base);

  // ---- rim
  let rim: THREE.MeshPhysicalMaterial;
  const edge = m.edgeColor ? new THREE.Color(m.edgeColor) : null;
  if (style === 'metallic') rim = makeChrome(edge ?? base);
  else if (edge) {
    // Two-tone: opaque TPU bumper around the back (clear or coloured).
    rim = makeSolid(edge);
    if (style === 'leather') {
      rim.normalMap = null;
      rim.roughnessMap = null;
      rim.roughness = 0.55;
    }
  } else if (hasArt && !isClear) rim = makeSolid(base);
  else rim = back;

  // CaseTextures.surface is a tileable grey-scale DETAIL texture (leather grain,
  // fabric weave...). It never replaces the case colour: CaseMaterial.baseColor
  // stays the albedo and the texture only modulates micro-roughness. Leather
  // already gets a procedural grain normal map, so the surface is skipped there.
  if (surface && !isClear && style !== 'leather' && !back.roughnessMap) {
    surface.wrapS = surface.wrapT = THREE.RepeatWrapping;
    surface.repeat.set(1 / 10, 1 / 10);
    surface.colorSpace = THREE.NoColorSpace;
    surface.needsUpdate = true;
    back.roughnessMap = surface;
    back.roughness = Math.min(1, back.roughness * 1.1);
  }

  const trim = rim;
  const metal = new THREE.MeshPhysicalMaterial({
    color: style === 'metallic' ? (edge ?? base) : new THREE.Color(edge && luminance(edge) < 0.35 ? '#3a3b3f' : '#c9ccd1'),
    metalness: 1,
    roughness: 0.18,
    clearcoat: 0.6,
    envMapIntensity: 1.2,
    side: THREE.DoubleSide,
  });
  // MagSafe magnet ring seen through clear backs: frosted white plastic over the magnets
  // (dark-tinted cases get a grey ring). A touch of emissive keeps it legible on any phone colour.
  const darkRing = luminance(base) < 0.3 && style !== 'clear';
  const magsafe = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(darkRing ? '#6a6c72' : '#f7f8fa'),
    metalness: 0,
    roughness: 0.5,
    clearcoat: 0.4,
    clearcoatRoughness: 0.3,
    emissive: new THREE.Color(darkRing ? '#1a1b1e' : '#ffffff'),
    emissiveIntensity: darkRing ? 0.3 : 0.07,
    envMapIntensity: 1,
  });
  const emboss = makeSolid(base.clone().multiplyScalar(luminance(base) > 0.5 ? 0.93 : 1.15));
  emboss.normalMap = null;
  emboss.roughness = Math.min(1, back.roughness + 0.12);
  emboss.polygonOffset = true;
  emboss.polygonOffsetFactor = -1;
  emboss.polygonOffsetUnits = -4;
  const thread = new THREE.MeshPhysicalMaterial({
    color: base.clone().lerp(new THREE.Color('#f2e6d0'), 0.55),
    roughness: 0.85,
    sheen: 0.6,
    sheenColor: new THREE.Color('#ffffff'),
  });
  const decal = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    transparent: true,
    depthWrite: false,
    roughness: isClear ? 0.25 : Math.max(0.3, back.roughness * 0.8),
    metalness: 0,
    clearcoat: isClear ? 0.8 : back.clearcoat,
    clearcoatRoughness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
  });

  const all = Array.from(new Set<THREE.Material>([rim, back, trim, metal, magsafe, emboss, thread, decal]));
  for (const mat of all) mat.userData.baseTransparent = mat.transparent;
  for (const mat of all) mat.userData.baseOpacity = mat.opacity;
  return {
    rim,
    back,
    trim,
    metal,
    magsafe,
    emboss,
    thread,
    decal,
    isClear,
    seeThroughBack: isClear || hasArt,
    all,
    dispose() {
      all.forEach((x) => x.dispose());
      owned.forEach((t) => t.dispose());
    },
  };
}

function luminance(c: THREE.Color) {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

// ---------------------------------------------------------------------------
// Procedural textures (module-level singletons, generated once per session)
// ---------------------------------------------------------------------------

let _leatherN: THREE.Texture | null = null;
let _leatherR: THREE.Texture | null = null;
let _grainN: THREE.Texture | null = null;

function hasDOM() {
  return typeof document !== 'undefined';
}

/** Seeded PRNG. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable height field of pebbled leather (Worley-like cells). */
function leatherHeight(size: number): Float32Array {
  const rand = rng(1337);
  const cells = 26;
  const pts: [number, number][] = [];
  for (let i = 0; i < cells * cells; i++) {
    const cx = i % cells;
    const cy = Math.floor(i / cells);
    pts.push([(cx + 0.15 + rand() * 0.7) / cells, (cy + 0.15 + rand() * 0.7) / cells]);
  }
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const gx = Math.floor(u * cells);
      const gy = Math.floor(v * cells);
      let d1 = 9;
      let d2 = 9;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const cx = (gx + ox + cells) % cells;
          const cy = (gy + oy + cells) % cells;
          const p = pts[cy * cells + cx];
          let dx = p[0] - u;
          let dy = p[1] - v;
          dx -= Math.round(dx);
          dy -= Math.round(dy);
          const d = Math.sqrt(dx * dx + dy * dy) * cells;
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      // ridges (creases) where d1 ≈ d2, domes in cell centres
      const crease = Math.min(1, (d2 - d1) * 2.2);
      h[y * size + x] = Math.sqrt(crease) * (1 - 0.35 * d1) + (rand() - 0.5) * 0.05;
    }
  }
  return h;
}

function heightToNormal(h: Float32Array, size: number, strength: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x - 1 + size) % size)];
      const r = h[y * size + ((x + 1) % size)];
      const d = h[((y - 1 + size) % size) * size + x];
      const u = h[((y + 1) % size) * size + x];
      let nx = (l - r) * strength;
      let ny = (d - u) * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Leather grain normal map; tile = 9 mm (geometry UVs are in mm). */
export function leatherNormalMap(): THREE.Texture {
  if (_leatherN) return _leatherN;
  const size = 256;
  const h = leatherHeight(size);
  _leatherN = heightToNormal(h, size, 3.2);
  _leatherN.repeat.set(1 / 9, 1 / 9);
  // roughness: creases slightly rougher
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.round(255 * (0.75 - 0.25 * h[i]));
    data.set([v, v, v, 255], i * 4);
  }
  _leatherR = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  _leatherR.wrapS = _leatherR.wrapT = THREE.RepeatWrapping;
  _leatherR.repeat.set(1 / 9, 1 / 9);
  _leatherR.generateMipmaps = true;
  _leatherR.minFilter = THREE.LinearMipmapLinearFilter;
  _leatherR.needsUpdate = true;
  return _leatherN;
}

export function leatherRoughnessMap(): THREE.Texture {
  if (!_leatherR) leatherNormalMap();
  return _leatherR!;
}

/** Fine micro-grain (matte plastic / silicone); tile = 4 mm. */
export function grainNormalMap(): THREE.Texture {
  if (_grainN) return _grainN;
  const size = 128;
  const rand = rng(42);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = rand();
  // blur once (wrap) for a soft grain
  const b = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let s = 0;
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) s += h[((y + oy + size) % size) * size + ((x + ox + size) % size)];
      b[y * size + x] = s / 9;
    }
  _grainN = heightToNormal(b, size, 2.5);
  _grainN.repeat.set(1 / 4, 1 / 4);
  return _grainN;
}

export { hasDOM };
