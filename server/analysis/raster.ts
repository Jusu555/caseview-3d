/** Raster helpers (RGBA buffers), colour math and binary morphology. */
import sharp from 'sharp';

export interface Raster {
  data: Uint8Array; // RGBA, row-major
  width: number;
  height: number;
  /** True if the source had meaningful transparency (e.g. a cut-out PNG). */
  hasTransparency: boolean;
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

sharp.cache(false);

export async function decodeImage(buf: Buffer, maxDim: number): Promise<Raster> {
  const { data, info } = await sharp(buf, { failOn: 'none', limitInputPixels: 80_000_000, animated: false })
    .rotate() // honour EXIF orientation
    .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const arr = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return { data: arr, width: info.width, height: info.height, hasTransparency: detectTransparency(arr, info.width, info.height) };
}

function detectTransparency(d: Uint8Array, w: number, h: number): boolean {
  let transparent = 0;
  let total = 0;
  const step = Math.max(1, Math.floor((w + h) / 400));
  for (let x = 0; x < w; x += step) {
    total += 2;
    if (d[(x) * 4 + 3] < 200) transparent++;
    if (d[((h - 1) * w + x) * 4 + 3] < 200) transparent++;
  }
  for (let y = 0; y < h; y += step) {
    total += 2;
    if (d[(y * w) * 4 + 3] < 200) transparent++;
    if (d[(y * w + w - 1) * 4 + 3] < 200) transparent++;
  }
  return transparent / Math.max(1, total) > 0.3;
}

export async function rasterFromRaw(data: Uint8Array, width: number, height: number): Promise<Raster> {
  return { data, width, height, hasTransparency: detectTransparency(data, width, height) };
}

/** Rotate a raster by an arbitrary angle (degrees, clockwise) using sharp; fills with `bg`. */
export async function rotateRaster(r: Raster, angle: number, bg: RGB | null): Promise<Raster> {
  const { data, info } = await sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength), {
    raw: { width: r.width, height: r.height, channels: 4 },
  })
    .rotate(angle, { background: bg ? { r: bg.r, g: bg.g, b: bg.b, alpha: 1 } : { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    width: info.width,
    height: info.height,
    hasTransparency: r.hasTransparency,
  };
}

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

const SRGB_TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const R = SRGB_TO_LIN[r | 0];
  const G = SRGB_TO_LIN[g | 0];
  const B = SRGB_TO_LIN[b | 0];
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x);
  y = f(y);
  z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function deltaE(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function toHex({ r, g, b }: RGB): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function hexToRgb(hex: string): RGB {
  const m = hex.replace('#', '');
  const n = parseInt(m.length === 3 ? m.replace(/(.)/g, '$1$1') : m, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function saturation({ r, g, b }: RGB): number {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
}

export function luminance({ r, g, b }: RGB): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function mixHex(hex: string, toward: RGB, t: number): string {
  const c = hexToRgb(hex);
  return toHex({ r: c.r + (toward.r - c.r) * t, g: c.g + (toward.g - c.g) * t, b: c.b + (toward.b - c.b) * t });
}

// ---------------------------------------------------------------------------
// Binary morphology (box kernels via running sums) and connected components
// ---------------------------------------------------------------------------

function boxPass(src: Uint8Array, w: number, h: number, r: number, horizontal: boolean, mode: 'dilate' | 'erode'): Uint8Array {
  const out = new Uint8Array(w * h);
  const len = horizontal ? w : h;
  const lines = horizontal ? h : w;
  const win = 2 * r + 1;
  for (let l = 0; l < lines; l++) {
    let count = 0;
    const idx = (i: number) => (horizontal ? l * w + i : i * w + l);
    // Out-of-bounds counts as 0 for dilate and 1 for erode (so borders don't erode).
    const oob = mode === 'erode' ? 1 : 0;
    for (let i = -r; i <= r; i++) count += i < 0 || i >= len ? oob : src[idx(i)];
    for (let i = 0; i < len; i++) {
      out[idx(i)] = mode === 'dilate' ? (count > 0 ? 1 : 0) : count === win ? 1 : 0;
      const add = i + r + 1;
      const rem = i - r;
      count += add >= len ? oob : src[idx(add)];
      count -= rem < 0 ? oob : src[idx(rem)];
    }
  }
  return out;
}

export function dilate(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return m;
  return boxPass(boxPass(m, w, h, r, true, 'dilate'), w, h, r, false, 'dilate');
}

export function erode(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return m;
  return boxPass(boxPass(m, w, h, r, true, 'erode'), w, h, r, false, 'erode');
}

export interface Components {
  labels: Int32Array;
  sizes: number[]; // index = label-1
}

/** 4-connected component labelling of a binary mask. */
export function labelComponents(m: Uint8Array, w: number, h: number): Components {
  const labels = new Int32Array(w * h);
  const sizes: number[] = [];
  const queue = new Int32Array(w * h);
  let next = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || labels[i]) continue;
    next++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    labels[i] = next;
    let size = 0;
    while (head < tail) {
      const p = queue[head++];
      size++;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0 && m[p - 1] && !labels[p - 1]) (labels[p - 1] = next), (queue[tail++] = p - 1);
      if (x < w - 1 && m[p + 1] && !labels[p + 1]) (labels[p + 1] = next), (queue[tail++] = p + 1);
      if (y > 0 && m[p - w] && !labels[p - w]) (labels[p - w] = next), (queue[tail++] = p - w);
      if (y < h - 1 && m[p + w] && !labels[p + w]) (labels[p + w] = next), (queue[tail++] = p + w);
    }
    sizes.push(size);
  }
  return { labels, sizes };
}

/** Fill holes: any 0-region not connected to the image border becomes 1. */
export function fillHoles(m: Uint8Array, w: number, h: number): Uint8Array {
  const outside = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let tail = 0;
  const push = (p: number) => {
    if (!m[p] && !outside[p]) {
      outside[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  let head = 0;
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < w * (h - 1)) push(p + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = outside[i] ? 0 : 1;
  return out;
}

/** Sobel gradient magnitude of luminance (0..~1450). */
export function sobel(r: Raster): Float32Array {
  const { data, width: w, height: h } = r;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = lum[i - w + 1] + 2 * lum[i + 1] + lum[i + w + 1] - lum[i - w - 1] - 2 * lum[i - 1] - lum[i + w - 1];
      const gy = lum[i + w - 1] + 2 * lum[i + w] + lum[i + w + 1] - lum[i - w - 1] - 2 * lum[i - w] - lum[i - w + 1];
      out[i] = Math.hypot(gx, gy);
    }
  }
  return out;
}

/** Deterministic PRNG (mulberry32) so analysis is reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
