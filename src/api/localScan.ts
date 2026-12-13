/**
 * In-browser fallback analysis for uploaded photos when no scanner server is reachable
 * (e.g. static hosting). A lighter version of server/analysis: border flood-fill
 * segmentation, crop, see-through alpha, rectification to the phone's back aspect.
 */
import type { CaseSpec, CaseStyle, PhoneModelId } from '../shared/types';
import { PHONES } from '../data/phones';

const TEX_H = 1024;

async function loadBitmap(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function hex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

export async function analyseImageInBrowser(
  file: File,
  opts: { preferredModel?: PhoneModelId; title?: string; onStage?: (s: import('../shared/types').ScanStage, m: string) => void; signal?: AbortSignal } = {},
): Promise<CaseSpec> {
  const model: PhoneModelId = opts.preferredModel ?? 'iphone-18-pro';
  const phone = PHONES[model];
  opts.onStage?.('analyzing', 'Analysing photo in your browser…');
  const bmp = await loadBitmap(file);
  if (opts.signal?.aborted) throw new DOMException('Scan aborted', 'AbortError');
  const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  opts.onStage?.('segmenting', 'Segmenting the case…');
  // Background colour = median of border pixels
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  for (const i of border) {
    rs.push(d[i * 4]);
    gs.push(d[i * 4 + 1]);
    bs.push(d[i * 4 + 2]);
  }
  const med = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];
  const bg = [med(rs), med(gs), med(bs)];
  const transparentBg = d[3] < 200 && d[(w * h - 1) * 4 + 3] < 200;
  const dist = (i: number) =>
    transparentBg ? (d[i * 4 + 3] < 32 ? 0 : 255) : Math.hypot(d[i * 4] - bg[0], d[i * 4 + 1] - bg[1], d[i * 4 + 2] - bg[2]);
  const tol = 32;
  const isBg = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let tail = 0;
  for (const i of border) if (!isBg[i] && dist(i) < tol) (isBg[i] = 1), (queue[tail++] = i);
  for (let head = 0; head < tail; head++) {
    const p = queue[head];
    const x = p % w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q >= 0 && q < w * h && !isBg[q] && dist(q) < tol) (isBg[q] = 1), (queue[tail++] = q);
    }
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!isBg[y * w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  const segmented = x1 > x0 && y1 > y0 && (x1 - x0) * (y1 - y0) > w * h * 0.03;
  if (!segmented) (x0 = 0), (y0 = 0), (x1 = w - 1), (y1 = h - 1);

  // Alpha: background-coloured pixels (outside or see-through) become transparent
  let sum = [0, 0, 0], n = 0, see = 0, total = 0, sq = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      const dd = dist(i);
      const a = isBg[i] ? 0 : Math.max(0, Math.min(1, (dd - tol * 0.9) / (tol * 1.3)));
      d[i * 4 + 3] = Math.round(a * 255);
      total++;
      if (a < 0.5) see++;
      else {
        n++;
        sum = [sum[0] + d[i * 4], sum[1] + d[i * 4 + 1], sum[2] + d[i * 4 + 2]];
        sq += d[i * 4] ** 2 + d[i * 4 + 1] ** 2 + d[i * 4 + 2] ** 2;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const mean = n ? sum.map((s) => s / n) : [200, 200, 200];
  const variance = n ? sq / n - (mean[0] ** 2 + mean[1] ** 2 + mean[2] ** 2) : 0;
  const std = Math.sqrt(Math.max(0, variance / 3));
  const seeFrac = total ? see / total : 0;
  const title = opts.title ?? '';
  const clearKw = /clear|transparent|crystal|bening|ใส/i.test(title);
  let style: CaseStyle = std > 40 ? 'printed' : seeFrac > 0.5 || clearKw ? 'clear' : 'solid';
  if (/leather|kulit/i.test(title)) style = 'leather';

  opts.onStage?.('fitting', `Fitting to ${phone.name}…`);
  const out = document.createElement('canvas');
  out.height = TEX_H;
  out.width = Math.round((TEX_H * phone.widthMm) / phone.heightMm);
  const octx = out.getContext('2d')!;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(canvas, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, out.width, out.height);
  const base = hex(mean[0], mean[1], mean[2]);
  const clear = style === 'clear';
  opts.onStage?.('done', 'Case ready');
  return {
    id: `local-${Date.now().toString(36)}`,
    source: { marketplace: 'upload', title: title || file.name || 'Uploaded case photo', imageUrls: [] },
    compatibleModels: [],
    suggestedModel: model,
    style,
    material: clear
      ? { baseColor: '#f4f7fa', opacity: 0.2, transmission: 0.92, roughness: 0.06, metalness: 0, clearcoat: 1 }
      : { baseColor: base, opacity: 1, transmission: 0, roughness: style === 'printed' ? 0.35 : 0.6, metalness: 0, clearcoat: style === 'printed' ? 0.6 : 0.1 },
    palette: [base],
    textures: style === 'printed' || style === 'leather' ? { back: out.toDataURL('image/png') } : {},
    features: {
      magsafeRing: /magsafe|magnetic/i.test(title),
      cameraGuard: 'raised-lip',
      wallThicknessMm: 1.3,
      backThicknessMm: 1.2,
      screenLipMm: 0.7,
      cameraLipMm: 0.9,
      buttons: 'covered',
      kickstand: /kickstand|stand/i.test(title),
      lanyardHoles: /lanyard|strap/i.test(title),
      cornerBumpers: /shockproof|bumper|airbag|rugged/i.test(title),
    },
    confidence: segmented ? 0.45 : 0.2,
    notes: [
      'Scanner server unavailable — analysed the photo in your browser (basic mode)',
      segmented ? 'Segmented the case from a plain background' : 'Could not separate the case from the background — used the whole photo',
      `Style: ${style}`,
    ],
  };
}
