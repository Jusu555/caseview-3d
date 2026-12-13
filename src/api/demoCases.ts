/**
 * Eight built-in demo cases generated entirely client-side (works on static hosting with no
 * scanner server). Procedural textures are generated lazily on first call — nothing touches
 * `window`/`document` at import time.
 */
import type { CaseFeatures, CaseMaterial, CaseSpec, PhoneModelId } from '../shared/types';
import { PHONE_ORDER, PHONES } from '../data/phones';

const ALL_MODELS: PhoneModelId[] = [...PHONE_ORDER];

/** Back texture aspect: iPhone 18 Pro (other models stretch it slightly; patterns are abstract). */
const REF = PHONES['iphone-18-pro'];
const TEX_H = 1024;
const TEX_W = Math.round((TEX_H * REF.widthMm) / REF.heightMm);

const STANDARD: CaseFeatures = {
  magsafeRing: false,
  cameraGuard: 'raised-lip',
  wallThicknessMm: 1.3,
  backThicknessMm: 1.2,
  screenLipMm: 0.7,
  cameraLipMm: 0.9,
  buttons: 'covered',
  kickstand: false,
  lanyardHoles: false,
  cornerBumpers: false,
};

function demo(
  id: string,
  title: string,
  style: CaseSpec['style'],
  material: CaseMaterial,
  palette: string[],
  features: Partial<CaseFeatures>,
  notes: string[],
  textures: CaseSpec['textures'] = {},
): CaseSpec {
  return {
    id: `demo-${id}`,
    source: { marketplace: 'generic', title, brand: 'CaseView Demo', imageUrls: [] },
    compatibleModels: ALL_MODELS,
    suggestedModel: undefined,
    style,
    material,
    palette,
    textures,
    features: { ...STANDARD, ...features },
    confidence: 1,
    notes: ['Built-in demo case (no scan needed)', ...notes],
  };
}

// ---------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------

function makeNoise(seed: number) {
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = seed >>> 0;
  for (let i = 255; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const grad = (h: number, x: number, y: number) => {
    const g = h & 7;
    const u = g < 4 ? x : y;
    const v = g < 4 ? y : x;
    return ((g & 1) ? -u : u) + ((g & 2) ? -2 * v : 2 * v);
  };
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  /** 2D Perlin noise, roughly in [-1, 1]. Optional integer `period` makes it tile. */
  const noise = (x: number, y: number, period = 256) => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const X = ((fx % period) + period) % period;
    const Y = ((fy % period) + period) % period;
    const X1 = (X + 1) % period;
    const Y1 = (Y + 1) % period;
    const xf = x - fx;
    const yf = y - fy;
    const u = fade(xf);
    const v = fade(yf);
    const aa = perm[perm[X] + Y];
    const ab = perm[perm[X] + Y1];
    const ba = perm[perm[X1] + Y];
    const bb = perm[perm[X1] + Y1];
    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf));
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1));
    return (x1 + v * (x2 - x1)) * 0.35;
  };
  const fbm = (x: number, y: number, oct = 5) => {
    let a = 0.5;
    let f = 1;
    let sum = 0;
    for (let i = 0; i < oct; i++) {
      sum += a * noise(x * f, y * f);
      f *= 2.03;
      a *= 0.5;
    }
    return sum;
  };
  return { noise, fbm };
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

async function renderCanvas(w: number, h: number, draw: (ctx: Ctx2D, img: ImageData) => void): Promise<string | null> {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(w, h);
    draw(ctx, img);
    return c.toDataURL('image/png');
  }
  if (typeof OffscreenCanvas !== 'undefined' && typeof FileReader !== 'undefined') {
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(w, h);
    draw(ctx, img);
    const blob = await c.convertToBlob({ type: 'image/png' });
    return await new Promise<string>((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(blob);
    });
  }
  return null;
}

/** White marble with soft grey veins and thin warm-gold accents (original procedural art). */
async function marbleTexture(): Promise<string> {
  const { fbm } = makeNoise(20261213);
  const url = await renderCanvas(TEX_W, TEX_H, (ctx, img) => {
    const d = img.data;
    for (let y = 0; y < TEX_H; y++) {
      for (let x = 0; x < TEX_W; x++) {
        const nx = x / TEX_H;
        const ny = y / TEX_H;
        const warp = fbm(nx * 2.2 + 3.1, ny * 2.2 - 1.7, 5) * 3.2;
        const t = Math.sin((nx * 2.4 + ny * 5.2 + warp) * Math.PI);
        const vein = Math.pow(1 - Math.abs(t), 10); // thin bright ridges -> veins
        const soft = Math.pow(1 - Math.abs(t), 2.5) * 0.18;
        const cloud = fbm(nx * 6 + 11, ny * 6 + 7, 4) * 0.08;
        const gold = Math.pow(Math.max(0, 1 - Math.abs(Math.sin((nx * 1.3 - ny * 3.1 + warp * 0.8) * Math.PI)) * 18), 2);
        let r = 246 - 95 * vein - 60 * soft + 40 * cloud;
        let g = 245 - 95 * vein - 58 * soft + 40 * cloud;
        let b = 242 - 90 * vein - 52 * soft + 40 * cloud;
        r = r * (1 - gold) + 201 * gold;
        g = g * (1 - gold) + 163 * gold;
        b = b * (1 - gold) + 92 * gold;
        const i = (y * TEX_W + x) * 4;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
  return url ?? svgMarbleFallback();
}

function svgMarbleFallback(): string {
  const paths: string[] = [];
  for (let i = 0; i < 9; i++) {
    const y = 60 + i * 115;
    paths.push(
      `<path d="M-20 ${y} C ${TEX_W * 0.3} ${y - 90}, ${TEX_W * 0.6} ${y + 140}, ${TEX_W + 20} ${y + 30}" stroke="${i % 3 === 0 ? '#c9a35c' : '#9a9a9e'}" stroke-width="${i % 3 === 0 ? 2 : 5}" fill="none" opacity="0.55"/>`,
    );
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TEX_W}" height="${TEX_H}"><rect width="100%" height="100%" fill="#f6f5f2"/>${paths.join('')}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Tileable leather grain (256²), grey-scale detail meant to multiply over baseColor. */
async function leatherGrain(): Promise<string | undefined> {
  const S = 256;
  const { noise } = makeNoise(77);
  const url = await renderCanvas(S, S, (ctx, img) => {
    const d = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        // Periodic octaves (period = lattice cells across the tile) -> seamless tiling
        const n1 = noise((x / S) * 24, (y / S) * 24, 24);
        const n2 = noise((x / S) * 48 + 5, (y / S) * 48 + 9, 48);
        const pebble = Math.abs(n1) * 0.7 + Math.abs(n2) * 0.3;
        const v = 200 + 55 * (1 - Math.min(1, pebble * 2.4));
        const i = (y * S + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
  return url ?? undefined;
}

// ---------------------------------------------------------------------------

let cache: Promise<CaseSpec[]> | null = null;

export function getDemoCases(): Promise<CaseSpec[]> {
  cache ??= buildDemoCases().catch((e) => {
    cache = null;
    throw e;
  });
  return cache;
}

async function buildDemoCases(): Promise<CaseSpec[]> {
  const [marble, grain] = await Promise.all([marbleTexture(), leatherGrain()]);
  return [
    demo(
      'crystal-clear-magsafe',
      'Crystal Clear MagSafe Case',
      'clear',
      { baseColor: '#f4f7fa', opacity: 0.18, transmission: 0.94, roughness: 0.05, metalness: 0, clearcoat: 1 },
      ['#f4f7fa', '#e3e8ee', '#c9ced6'],
      { magsafeRing: true, cornerBumpers: true },
      ['Detected: clear TPU, MagSafe ring, raised camera lip, air-cushion corners'],
    ),
    demo(
      'smoke-tinted',
      'Smoke Tint Case',
      'tinted',
      { baseColor: '#3c4048', opacity: 0.5, transmission: 0.65, roughness: 0.08, metalness: 0, clearcoat: 1 },
      ['#3c4048', '#5d626b', '#22252a'],
      {},
      ['Detected: tinted transparent, raised camera lip'],
    ),
    demo(
      'frosted-black',
      'Frosted Midnight Case',
      'frosted',
      { baseColor: '#2b2d31', opacity: 0.7, transmission: 0.45, roughness: 0.72, metalness: 0, clearcoat: 0, edgeColor: '#141518' },
      ['#2b2d31', '#141518', '#4a4d53'],
      { magsafeRing: true, buttons: 'cutout' },
      ['Detected: frosted translucent back, soft-touch black bumper, MagSafe ring'],
    ),
    demo(
      'lavender-silicone',
      'Lavender Silicone Case',
      'solid',
      { baseColor: '#c8b6e2', opacity: 1, transmission: 0, roughness: 0.8, metalness: 0, clearcoat: 0 },
      ['#c8b6e2', '#b3a0d1', '#e2d8f0'],
      { magsafeRing: true, wallThicknessMm: 1.5 },
      ['Detected: liquid silicone, microfiber lining, MagSafe ring'],
    ),
    demo(
      'saddle-leather',
      'Saddle Leather Case',
      'leather',
      { baseColor: '#8b5a2b', opacity: 1, transmission: 0, roughness: 0.62, metalness: 0, clearcoat: 0.12 },
      ['#8b5a2b', '#6e4520', '#a87545'],
      { magsafeRing: true, wallThicknessMm: 1.6, backThicknessMm: 1.5, buttons: 'cutout' },
      ['Detected: full-grain style leather, aluminium buttons, MagSafe ring'],
      grain ? { surface: grain } : {},
    ),
    demo(
      'rugged-armor-black',
      'Rugged Armor Case',
      'rugged',
      { baseColor: '#1f2023', opacity: 1, transmission: 0, roughness: 0.84, metalness: 0.04, clearcoat: 0, edgeColor: '#2c2e33' },
      ['#1f2023', '#2c2e33', '#3b3e44'],
      {
        wallThicknessMm: 3,
        backThicknessMm: 2.6,
        screenLipMm: 1.5,
        cameraLipMm: 1.6,
        cornerBumpers: true,
        kickstand: true,
        cameraGuard: 'slider',
        lanyardHoles: true,
      },
      ['Detected: rugged armour, camera slide cover, kickstand, lanyard holes'],
    ),
    demo(
      'marble-swirl',
      'Marble Swirl Case',
      'printed',
      { baseColor: '#f3f2ef', opacity: 1, transmission: 0, roughness: 0.3, metalness: 0, clearcoat: 0.75 },
      ['#f3f2ef', '#a4a4a8', '#c9a35c'],
      { buttons: 'covered' },
      ['Detected: printed artwork (procedural marble), glossy finish'],
      { back: marble },
    ),
    demo(
      'chrome-edge-clear',
      'Chrome Edge Clear Case',
      'clear',
      { baseColor: '#f4f7fa', opacity: 0.2, transmission: 0.92, roughness: 0.05, metalness: 0, clearcoat: 1, edgeColor: '#d9dde3' },
      ['#f4f7fa', '#d9dde3', '#aeb4bc'],
      { magsafeRing: true, wallThicknessMm: 1.1 },
      ['Detected: clear back, electroplated chrome bumper, MagSafe ring'],
    ),
  ];
}
