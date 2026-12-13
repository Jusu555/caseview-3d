/**
 * Image analysis pipeline:
 *   score candidates -> pick best "back of case" image -> segment -> deskew -> crop ->
 *   orient (camera top-left, back view) -> stats/palette/style -> rectified PNG texture.
 */
import sharp from 'sharp';
import type { CaseMaterial, CaseStyle, PhoneSpec } from '../../src/shared/types';
import type { CaseHints } from '../lib/models';
import { computePalette } from './palette';
import { decodeImage, deltaE, erode, rgbToLab, rotateRaster, sobel, toHex, type Raster } from './raster';
import { segment, silhouetteOrientation, type Segmentation } from './segment';
import { classifyStyle, featuresFor, materialFor, type ImageStats } from './style';

export { segment, silhouetteOrientation } from './segment';
export { computePalette } from './palette';
export { decodeImage } from './raster';

export const TEXTURE_HEIGHT = 1024;

// ---------------------------------------------------------------------------
// Candidate scoring
// ---------------------------------------------------------------------------

export interface CandidateScore {
  index: number;
  score: number;
  reasons: string[];
  mode: Segmentation['mode'];
}

/** Score how likely an image is a clean "back of case" product shot. */
export async function scoreCandidate(buf: Buffer, index: number, targetAspect: number): Promise<CandidateScore> {
  const r = await decodeImage(buf, 256);
  const seg = segment(r, { fast: true });
  const reasons: string[] = [];
  let s = 0;
  const { w, h } = { w: r.width, h: r.height };
  if (seg.mode === 'alpha') {
    s += 2.5;
    reasons.push('transparent cut-out');
  } else if (seg.mode === 'fallback') {
    s -= 2;
    reasons.push('busy background');
  } else {
    s += 2.5 * seg.borderUniformity;
    const bg = seg.bg!;
    const sat = Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b);
    if (seg.bgBrightness > 225 && sat < 20) {
      s += 0.6;
      reasons.push('plain white background');
    } else if (seg.borderUniformity > 0.8) reasons.push('plain background');
  }
  if (seg.areaFrac >= 0.1 && seg.areaFrac <= 0.8) s += 1;
  else s -= 1;
  s += seg.components === 1 ? 1.2 : seg.components === 2 ? 0.3 : seg.components === 0 ? 0 : -0.4 * (seg.components - 1);
  if (seg.components === 1 && seg.mode !== 'fallback') reasons.push('single object');
  const ar = seg.bbox.h / Math.max(1, seg.bbox.w);
  const dev = Math.min(Math.abs(Math.log(ar / targetAspect)), Math.abs(Math.log(1 / ar / targetAspect)) + 0.15);
  s += 1.8 * Math.exp(-3 * dev);
  if (dev < 0.15) reasons.push('phone-shaped silhouette');
  const cx = (seg.bbox.x + seg.bbox.w / 2) / w - 0.5;
  const cy = (seg.bbox.y + seg.bbox.h / 2) / h - 0.5;
  s += 0.6 * (1 - Math.min(1, 2 * Math.hypot(cx, cy)));
  const fill = (seg.areaFrac * w * h) / Math.max(1, seg.bbox.w * seg.bbox.h);
  s += Math.max(0, Math.min(1, (fill - 0.6) / 0.3));
  if (seg.smallComponents > 25) {
    s -= 1.5;
    reasons.push('lots of text/icons (infographic)');
  } else if (seg.smallComponents > 12) s -= 0.6;
  s -= 0.04 * index; // listings usually lead with the hero shot
  return { index, score: s, reasons, mode: seg.mode };
}

// ---------------------------------------------------------------------------
// Full analysis of the chosen image
// ---------------------------------------------------------------------------

export interface ImageAnalysis {
  style: CaseStyle;
  material: CaseMaterial;
  palette: string[];
  /** PNG data URL, back-view orientation, target phone aspect. Omitted for plain cases. */
  textureBack?: string;
  magsafeDetected: boolean;
  hasArtwork: boolean;
  stats: ImageStats;
  /** 0..1 quality of the segmentation (plain background, single clean object, phone aspect). */
  quality: number;
  notes: string[];
  features: ReturnType<typeof featuresFor>;
}

interface Crop {
  w: number;
  h: number;
  rgba: Uint8Array; // alpha = opacity
  mask: Uint8Array;
}

function cropSegment(r: Raster, seg: Segmentation): Crop {
  const { x, y, w, h } = seg.bbox;
  const rgba = new Uint8Array(w * h * 4);
  const mask = new Uint8Array(w * h);
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const si = (y + yy) * r.width + (x + xx);
      const di = yy * w + xx;
      rgba[di * 4] = r.data[si * 4];
      rgba[di * 4 + 1] = r.data[si * 4 + 1];
      rgba[di * 4 + 2] = r.data[si * 4 + 2];
      rgba[di * 4 + 3] = seg.mask[si] ? seg.opacity[si] : 0;
      mask[di] = seg.mask[si];
    }
  }
  return { w, h, rgba, mask };
}

function transformCrop(c: Crop, op: 'rot180' | 'flipH'): Crop {
  const { w, h } = c;
  const rgba = new Uint8Array(c.rgba.length);
  const mask = new Uint8Array(c.mask.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = y * w + x;
      const di = op === 'rot180' ? (h - 1 - y) * w + (w - 1 - x) : y * w + (w - 1 - x);
      rgba.set(c.rgba.subarray(si * 4, si * 4 + 4), di * 4);
      mask[di] = c.mask[si];
    }
  }
  return { w, h, rgba, mask };
}

function cropRaster(c: Crop): Raster {
  return { data: c.rgba, width: c.w, height: c.h, hasTransparency: false };
}

/** Decide whether the camera is at top-left; returns transforms to apply. */
function detectCameraCorner(c: Crop, edges: Float32Array): { rot180: boolean; flipH: boolean; confident: boolean } {
  const { w, h, rgba, mask } = c;
  const q = { tl: 0, tr: 0, bl: 0, br: 0 };
  const top = h * 0.36;
  const bottom = h * 0.64;
  for (let y = 0; y < h; y++) {
    if (y > top && y < bottom) continue;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const o = rgba[i * 4 + 3];
      const lum = 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
      let v = 0;
      if (o < 100) v += 1;
      else if (lum < 45) v += 0.7;
      if (edges[i] > 140) v += 0.5;
      if (!v) continue;
      const key = (y <= top ? 't' : 'b') + (x < w / 2 ? 'l' : 'r');
      q[key as keyof typeof q] += v;
    }
  }
  const eps = 0.004 * w * h;
  const topSum = q.tl + q.tr;
  const botSum = q.bl + q.br;
  const rot180 = botSum > topSum * 1.6 + eps;
  const [l, r] = rot180 ? [q.br, q.bl] : [q.tl, q.tr];
  const flipH = r > l * 1.6 + eps;
  const confident = Math.max(topSum, botSum) > Math.min(topSum, botSum) * 1.6 + eps;
  return { rot180, flipH, confident };
}

/** Look for a MagSafe-style ring (circle ~0.3 × case width, centred) in the luminance. */
function detectRing(c: Crop): boolean {
  const { w, h, rgba, mask } = c;
  const lumAt = (x: number, y: number): number | null => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= w || yi >= h) return null;
    const i = yi * w + xi;
    if (!mask[i]) return null;
    return 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
  };
  const N = 72;
  const delta = Math.max(2, w * 0.045);
  for (let cyf = 0.42; cyf <= 0.6; cyf += 0.03) {
    for (let rf = 0.22; rf <= 0.4; rf += 0.015) {
      const cx = w / 2;
      const cy = h * cyf;
      const rad = w * rf;
      let pos = 0;
      let neg = 0;
      let valid = 0;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const lr = lumAt(cx + ca * rad, cy + sa * rad);
        const li = lumAt(cx + ca * (rad - delta), cy + sa * (rad - delta));
        const lo = lumAt(cx + ca * (rad + delta), cy + sa * (rad + delta));
        if (lr === null || li === null || lo === null) continue;
        valid++;
        const d = lr - (li + lo) / 2;
        if (d > 10) pos++;
        else if (d < -10) neg++;
      }
      if (valid > N * 0.8 && Math.max(pos, neg) / valid > 0.78) return true;
    }
  }
  return false;
}

function computeStats(c: Crop, edges: Float32Array): { stats: ImageStats; interior: Uint8Array } {
  const { w, h, rgba, mask } = c;
  const k = Math.max(2, Math.round(w * 0.04));
  const interior = erode(mask, w, h, k);
  let n = 0;
  let seeSum = 0;
  let opaque = 0;
  let edgeCount = 0;
  let sL = 0, sA = 0, sB = 0, sL2 = 0, sA2 = 0, sB2 = 0, chroma = 0;
  for (let i = 0; i < w * h; i++) {
    if (!interior[i]) continue;
    n++;
    const o = rgba[i * 4 + 3] / 255;
    seeSum += 1 - o;
    if (o > 0.5) {
      opaque++;
      const [L, A, B] = rgbToLab(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
      sL += L; sA += A; sB += B;
      sL2 += L * L; sA2 += A * A; sB2 += B * B;
      chroma += Math.hypot(A, B);
      if (edges[i] > 100) edgeCount++;
    }
  }
  const varOf = (s: number, s2: number) => (opaque ? Math.max(0, s2 / opaque - (s / opaque) ** 2) : 0);
  const labStd = Math.sqrt(varOf(sL, sL2) + varOf(sA, sA2) + varOf(sB, sB2));
  const interiorPal = computePalette(rgba, w * h, (i) => interior[i] === 1 && rgba[i * 4 + 3] > 128, 3);
  // Rim band (outer walls, ~2.5% of the width — wall thickness seen from the back)
  const rimInner = erode(mask, w, h, Math.max(2, Math.round(w * 0.025)));
  let rimN = 0;
  let rimO = 0;
  const rimPal = computePalette(rgba, w * h, (i) => mask[i] === 1 && !rimInner[i] && rgba[i * 4 + 3] > 128, 2);
  for (let i = 0; i < w * h; i++) {
    if (mask[i] && !rimInner[i]) {
      rimN++;
      rimO += rgba[i * 4 + 3] / 255;
    }
  }
  const rimOpaque = rimN > 0 && rimO / rimN > 0.65;
  const seeThrough = n ? seeSum / n : 0;
  let rimColor: string | undefined;
  if (rimOpaque && rimPal[0] && rimPal[0].fraction > 0.72) {
    const intLab = interiorPal[0]?.lab;
    if ((intLab && deltaE(intLab, rimPal[0].lab) > 22) || (!intLab && seeThrough > 0.5)) rimColor = rimPal[0].hex;
    if (seeThrough > 0.5 && rimPal[0].lab[0] < 92) rimColor = rimPal[0].hex;
  }
  return {
    interior,
    stats: {
      seeThrough,
      labStd,
      edgeDensity: opaque ? edgeCount / opaque : 0,
      chroma: opaque ? chroma / opaque : 0,
      opaqueFrac: n ? opaque / n : 0,
      interiorColor: interiorPal[0]?.hex,
      rimColor,
      rimOpaque,
    },
  };
}

async function encodeTexture(c: Crop, phone: PhoneSpec): Promise<string> {
  const H = TEXTURE_HEIGHT;
  const W = Math.round((H * phone.widthMm) / phone.heightMm);
  const png = await sharp(Buffer.from(c.rgba.buffer, c.rgba.byteOffset, c.rgba.byteLength), {
    raw: { width: c.w, height: c.h, channels: 4 },
  })
    .resize(W, H, { fit: 'fill', kernel: 'lanczos3' })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

export interface AnalyseOptions {
  phone: PhoneSpec;
  hints: CaseHints;
  /** Force texture output even for plain cases. */
  alwaysTexture?: boolean;
}

export async function analyseImage(buf: Buffer, opts: AnalyseOptions): Promise<ImageAnalysis> {
  const notes: string[] = [];
  let r = await decodeImage(buf, 1400);
  let seg = segment(r);
  if (seg.mode !== 'fallback') {
    const { tilt, elongation } = silhouetteOrientation(seg);
    if (elongation > 1.25 && Math.abs(tilt) > 2.5) {
      r = await rotateRaster(r, -tilt, seg.bg);
      seg = segment(r);
      if (Math.abs(tilt) > 45) notes.push('Rotated the photo upright (case was lying sideways)');
      else notes.push(`Straightened the case by ${Math.abs(tilt).toFixed(0)}°`);
    }
  }
  if (seg.mode === 'fallback') notes.push('Busy background — used a centred crop (lower confidence)');
  else if (seg.mode === 'alpha') notes.push('Used the transparent cut-out as the case silhouette');
  else notes.push(`Segmented the case from a ${seg.bgBrightness > 225 ? 'white' : 'plain'} background (${Math.round(seg.areaFrac * 100)}% of frame)`);

  let crop = cropSegment(r, seg);
  let edges = sobel(cropRaster(crop));
  const cam = seg.mode === 'fallback' ? { rot180: false, flipH: false, confident: false } : detectCameraCorner(crop, edges);
  if (cam.rot180) {
    crop = transformCrop(crop, 'rot180');
    notes.push('Rotated 180° (camera was at the bottom)');
  }
  if (cam.flipH) {
    crop = transformCrop(crop, 'flipH');
    notes.push('Flipped horizontally to back-view orientation (camera on the left)');
  }
  if (cam.rot180 || cam.flipH) edges = sobel(cropRaster(crop));

  const { stats } = computeStats(crop, edges);
  const decision = classifyStyle(seg.mode === 'fallback' ? { ...stats, seeThrough: 0 } : stats, opts.hints);
  const magsafeDetected = seg.mode !== 'fallback' && decision.style !== 'printed' && detectRing(crop);

  // Palette: opaque silhouette pixels (or everything for clear cases)
  let pal = computePalette(crop.rgba, crop.w * crop.h, (i) => crop.mask[i] === 1 && crop.rgba[i * 4 + 3] > 128, 5);
  const opaqueCount = (() => {
    let c = 0;
    for (let i = 0; i < crop.mask.length; i++) if (crop.mask[i] && crop.rgba[i * 4 + 3] > 128) c++;
    return c;
  })();
  if (opaqueCount < crop.w * crop.h * 0.03) pal = computePalette(crop.rgba, crop.w * crop.h, (i) => crop.mask[i] === 1, 5);
  const significant = pal.filter((p, i) => i === 0 || p.fraction >= 0.03);
  const palette = significant.map((p) => p.hex);

  const colorForMaterial = decision.style === 'printed' ? palette[0] : (stats.interiorColor ?? palette[0]);
  const material = materialFor(decision.style, colorForMaterial, opts.hints, stats.rimColor);
  const features = featuresFor(decision.style, opts.hints, magsafeDetected);

  let textureBack: string | undefined;
  if (decision.hasArtwork || opts.alwaysTexture) textureBack = await encodeTexture(crop, opts.phone);

  // Quality score
  const aspect = crop.h / Math.max(1, crop.w);
  const target = opts.phone.heightMm / opts.phone.widthMm;
  const aspectFit = Math.exp(-3 * Math.abs(Math.log(aspect / target)));
  let quality = seg.mode === 'fallback' ? 0.15 : 0.25 + 0.3 * seg.borderUniformity + 0.25 * aspectFit + (seg.components <= 1 ? 0.15 : 0.05);
  if (seg.mode === 'alpha') quality = Math.max(quality, 0.75 + 0.2 * aspectFit);
  quality = Math.max(0, Math.min(1, quality));
  if (aspectFit < 0.5 && seg.mode !== 'fallback') notes.push('Silhouette aspect differs from the phone — photo may show multiple items or an angled view');

  notes.push(`Style: ${decision.style} (${decision.reason})`);
  if (magsafeDetected && !opts.hints.magsafe) notes.push('Spotted a circular MagSafe-style ring in the photo');
  return { style: decision.style, material, palette, textureBack, magsafeDetected, hasArtwork: decision.hasArtwork, stats, quality, notes, features };
}

/** Build a CaseSpec look from keywords only (no usable image). */
export function lookFromHints(hints: CaseHints, phone: PhoneSpec): Pick<ImageAnalysis, 'style' | 'material' | 'palette' | 'features'> {
  void phone;
  const d = classifyStyle(null, hints);
  const color = hints.colors[0]?.hex;
  return {
    style: d.style,
    material: materialFor(d.style, color, hints),
    palette: hints.colors.map((c) => c.hex).slice(0, 5),
    features: featuresFor(d.style, hints, false),
  };
}

export { toHex };
