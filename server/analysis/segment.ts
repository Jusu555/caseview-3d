/**
 * Case segmentation: flood-fill the (near-uniform) background from the image border,
 * morphological cleanup, largest connected component, hole filling.
 * Also computes a per-pixel "opacity" (0..1) inside the silhouette: pixels that look like the
 * background (see-through parts of a clear case, camera cut-outs) get opacity ~0.
 */
import { dilate, erode, fillHoles, labelComponents, type Raster, type RGB } from './raster';

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Segmentation {
  mode: 'alpha' | 'color' | 'fallback';
  /** 1 = inside the case silhouette (holes filled). */
  mask: Uint8Array;
  /** Per-pixel opacity 0..255 inside the silhouette (0 = see-through), 0 outside. */
  opacity: Uint8Array;
  bbox: BBox;
  areaFrac: number;
  bg: RGB | null;
  /** Fraction of border pixels close to the background colour (1 = perfectly plain). */
  borderUniformity: number;
  bgBrightness: number;
  /** Number of significant foreground components (>1.5% of the image). */
  components: number;
  /** Number of tiny components (text/icons) — high on infographics. */
  smallComponents: number;
  tolerance: number;
  width: number;
  height: number;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function borderIndices(w: number, h: number, band: number): number[] {
  const idx: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < band || y < band || x >= w - band || y >= h - band) idx.push(y * w + x);
      else if (x === band) x = w - band - 1; // skip interior quickly
    }
  }
  return idx;
}

function bboxOf(mask: Uint8Array, w: number, h: number): BBox {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w, h };
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

interface Core {
  mask: Uint8Array;
  components: number;
  smallComponents: number;
  areaFrac: number;
}

function cleanupAndPick(fg: Uint8Array, w: number, h: number): Core {
  const r = Math.max(1, Math.round(Math.min(w, h) / 220));
  const opened = dilate(erode(fg, w, h, r), w, h, r);
  const { labels, sizes } = labelComponents(opened, w, h);
  const total = w * h;
  let best = -1;
  let bestSize = 0;
  let significant = 0;
  let small = 0;
  sizes.forEach((s, i) => {
    if (s > bestSize) {
      bestSize = s;
      best = i + 1;
    }
    if (s > total * 0.015) significant++;
  });
  // Count tiny components on the raw (un-opened) mask too: text strokes vanish after opening.
  const raw = labelComponents(fg, w, h);
  for (const s of raw.sizes) if (s > 3 && s < total * 0.003) small++;
  const mask = new Uint8Array(total);
  if (best > 0) for (let i = 0; i < total; i++) mask[i] = labels[i] === best ? 1 : 0;
  const filled = fillHoles(mask, w, h);
  let area = 0;
  for (let i = 0; i < total; i++) area += filled[i];
  return { mask: filled, components: significant, smallComponents: small, areaFrac: area / total };
}

export function segment(r: Raster, opts: { fast?: boolean } = {}): Segmentation {
  const { data, width: w, height: h } = r;
  const total = w * h;
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.01));
  const border = borderIndices(w, h, band);

  // --- Alpha mode: transparent cut-out PNGs -------------------------------
  if (r.hasTransparency) {
    const fg = new Uint8Array(total);
    for (let i = 0; i < total; i++) fg[i] = data[i * 4 + 3] >= 32 ? 1 : 0;
    // Background = transparent region connected to the border; enclosed transparent = see-through.
    const core = cleanupAndPick(fg, w, h);
    const opacity = new Uint8Array(total);
    for (let i = 0; i < total; i++) opacity[i] = core.mask[i] ? data[i * 4 + 3] : 0;
    return {
      mode: 'alpha',
      mask: core.mask,
      opacity,
      bbox: bboxOf(core.mask, w, h),
      areaFrac: core.areaFrac,
      bg: null,
      borderUniformity: 1,
      bgBrightness: 255,
      components: core.components,
      smallComponents: core.smallComponents,
      tolerance: 0,
      width: w,
      height: h,
    };
  }

  // --- Colour mode ---------------------------------------------------------
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (const i of border) {
    rs.push(data[i * 4]);
    gs.push(data[i * 4 + 1]);
    bs.push(data[i * 4 + 2]);
  }
  const bg: RGB = { r: median(rs), g: median(gs), b: median(bs) };
  const dist = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const dr = data[i * 4] - bg.r;
    const dg = data[i * 4 + 1] - bg.g;
    const db = data[i * 4 + 2] - bg.b;
    dist[i] = Math.sqrt(dr * dr + dg * dg + db * db);
  }
  const bd = border.map((i) => dist[i]).sort((a, b) => a - b);
  const uniformity = bd.filter((d) => d < 30).length / Math.max(1, bd.length);
  const p75 = bd[Math.floor(bd.length * 0.75)] ?? 0;
  const baseTol = Math.max(16, Math.min(50, p75 * 1.6 + 14));
  const bgBrightness = (bg.r + bg.g + bg.b) / 3;

  const fallback = (): Segmentation => {
    // Busy background (lifestyle photo): assume a centred phone-shaped object.
    const bh = Math.round(h * 0.86);
    const bw = Math.min(w, Math.round(bh * 0.48));
    const bbox = { x: Math.round((w - bw) / 2), y: Math.round((h - bh) / 2), w: bw, h: bh };
    const mask = new Uint8Array(total);
    const opacity = new Uint8Array(total);
    for (let y = bbox.y; y < bbox.y + bbox.h; y++)
      for (let x = bbox.x; x < bbox.x + bbox.w; x++) {
        mask[y * w + x] = 1;
        opacity[y * w + x] = 255;
      }
    return {
      mode: 'fallback', mask, opacity, bbox, areaFrac: (bw * bh) / total, bg, borderUniformity: uniformity,
      bgBrightness, components: 0, smallComponents: 0, tolerance: baseTol, width: w, height: h,
    };
  };
  if (uniformity < 0.45) return fallback();

  const tolerances = opts.fast ? [baseTol] : [baseTol, baseTol * 0.6, baseTol * 0.38];
  let chosen: { core: Core; tol: number } | null = null;
  for (const tol of tolerances) {
    // Flood fill from border over pixels close to the background colour.
    const bgMask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let tail = 0;
    for (const i of border) {
      if (dist[i] < tol && !bgMask[i]) {
        bgMask[i] = 1;
        queue[tail++] = i;
      }
    }
    let head = 0;
    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < total - w ? p + w : -1];
      for (const q of nb) {
        if (q >= 0 && !bgMask[q] && dist[q] < tol) {
          bgMask[q] = 1;
          queue[tail++] = q;
        }
      }
    }
    const fg = new Uint8Array(total);
    for (let i = 0; i < total; i++) fg[i] = bgMask[i] ? 0 : 1;
    const core = cleanupAndPick(fg, w, h);
    chosen = { core, tol };
    if (core.areaFrac >= 0.04 && core.areaFrac <= 0.97) break;
  }
  const { core, tol } = chosen!;
  if (core.areaFrac < 0.01) return fallback();

  // Opacity: background-coloured pixels inside the silhouette are see-through.
  const opacity = new Uint8Array(total);
  const lo = tol * 0.9;
  const hi = tol * 2.2 + 6;
  for (let i = 0; i < total; i++) {
    if (!core.mask[i]) continue;
    opacity[i] = Math.round(255 * smoothstep(lo, hi, dist[i]));
  }
  return {
    mode: 'color',
    mask: core.mask,
    opacity,
    bbox: bboxOf(core.mask, w, h),
    areaFrac: core.areaFrac,
    bg,
    borderUniformity: uniformity,
    bgBrightness,
    components: core.components,
    smallComponents: core.smallComponents,
    tolerance: tol,
    width: w,
    height: h,
  };
}

/** Principal-axis tilt of the silhouette in degrees from vertical, plus elongation (major/minor). */
export function silhouetteOrientation(seg: Segmentation): { tilt: number; elongation: number } {
  const { mask, width: w, height: h } = seg;
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (mask[y * w + x]) {
        n++;
        sx += x;
        sy += y;
      }
  if (!n) return { tilt: 0, elongation: 1 };
  const cx = sx / n;
  const cy = sy / n;
  let mxx = 0;
  let myy = 0;
  let mxy = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (mask[y * w + x]) {
        const dx = x - cx;
        const dy = y - cy;
        mxx += dx * dx;
        myy += dy * dy;
        mxy += dx * dy;
      }
  mxx /= n;
  myy /= n;
  mxy /= n;
  const common = Math.sqrt(((mxx - myy) / 2) ** 2 + mxy * mxy);
  const l1 = (mxx + myy) / 2 + common;
  const l2 = (mxx + myy) / 2 - common;
  // Angle of the major axis from the x-axis
  const theta = 0.5 * Math.atan2(2 * mxy, mxx - myy);
  // Tilt from vertical, in (-90, 90]
  let tilt = (theta * 180) / Math.PI - 90;
  while (tilt <= -90) tilt += 180;
  while (tilt > 90) tilt -= 180;
  return { tilt, elongation: Math.sqrt(l1 / Math.max(1e-6, l2)) };
}
