import type { CaseFeatures, CaseMaterial, CaseSpec, CaseStyle, PhoneModelId, PhoneSpec } from '../../shared/types';

/**
 * Sample CaseSpecs covering every style, for the lab page, demos and tests.
 * `sampleCases(phone)` generates the printed-artwork texture with the right
 * aspect for that phone (browser only; in Node the artwork is omitted).
 */

export type SampleCaseId =
  | 'clear-magsafe'
  | 'tinted-blue'
  | 'frosted-black'
  | 'silicone-lavender'
  | 'leather-brown'
  | 'rugged-black'
  | 'printed-art'
  | 'metallic-edge';

export const SAMPLE_CASE_IDS: SampleCaseId[] = [
  'clear-magsafe',
  'tinted-blue',
  'frosted-black',
  'silicone-lavender',
  'leather-brown',
  'rugged-black',
  'printed-art',
  'metallic-edge',
];

const ALL_MODELS: PhoneModelId[] = ['iphone-18-pro', 'iphone-18-pro-max', 'iphone-duo', 'iphone-18', 'iphone-18e', 'iphone-air-2'];

const baseFeatures: CaseFeatures = {
  magsafeRing: false,
  cameraGuard: 'raised-lip',
  wallThicknessMm: 1.3,
  backThicknessMm: 1.2,
  screenLipMm: 0.8,
  cameraLipMm: 0.5,
  buttons: 'covered',
  kickstand: false,
  lanyardHoles: false,
  cornerBumpers: false,
};

function spec(
  id: SampleCaseId,
  title: string,
  style: CaseStyle,
  material: CaseMaterial,
  features: Partial<CaseFeatures>,
  palette: string[],
  brand: string,
): CaseSpec {
  return {
    id: `sample-${id}`,
    source: { marketplace: 'generic', title, brand, imageUrls: [] },
    compatibleModels: ALL_MODELS,
    style,
    material,
    palette,
    textures: {},
    features: { ...baseFeatures, ...features },
    confidence: 1,
    notes: ['Built-in sample case'],
  };
}

const mat = (m: Partial<CaseMaterial> & { baseColor: string }): CaseMaterial => ({
  opacity: 1,
  transmission: 0,
  roughness: 0.5,
  metalness: 0,
  clearcoat: 0,
  ...m,
});

const SAMPLES: Record<SampleCaseId, CaseSpec> = {
  'clear-magsafe': spec(
    'clear-magsafe',
    'Crystal Clear Case with MagSafe',
    'clear',
    mat({ baseColor: '#f6f8fa', opacity: 0.18, transmission: 0.96, roughness: 0.04, clearcoat: 1 }),
    { magsafeRing: true, wallThicknessMm: 1.2, cornerBumpers: true },
    ['#f6f8fa'],
    'Sample',
  ),
  'tinted-blue': spec(
    'tinted-blue',
    'Ocean Tint Clear Case',
    'tinted',
    mat({ baseColor: '#3d7fd9', opacity: 0.3, transmission: 0.9, roughness: 0.05, clearcoat: 1 }),
    { wallThicknessMm: 1.2, buttons: 'cutout' },
    ['#3d7fd9'],
    'Sample',
  ),
  'frosted-black': spec(
    'frosted-black',
    'Frosted Matte Black Case',
    'frosted',
    mat({ baseColor: '#2b2d31', opacity: 0.45, transmission: 0.85, roughness: 0.6, clearcoat: 0 }),
    { magsafeRing: true },
    ['#2b2d31'],
    'Sample',
  ),
  'silicone-lavender': spec(
    'silicone-lavender',
    'Soft-touch Silicone Case — Lavender',
    'solid',
    mat({ baseColor: '#b9a7dc', roughness: 0.62, clearcoat: 0 }),
    { wallThicknessMm: 1.5, backThicknessMm: 1.3, magsafeRing: true, screenLipMm: 0.9 },
    ['#b9a7dc'],
    'Sample',
  ),
  'leather-brown': spec(
    'leather-brown',
    'Genuine Leather Case — Saddle Brown',
    'leather',
    mat({ baseColor: '#7a4a2a', roughness: 0.5, clearcoat: 0.15 }),
    { wallThicknessMm: 1.4, backThicknessMm: 1.4, magsafeRing: true, cameraGuard: 'raised-lip' },
    ['#7a4a2a'],
    'Sample',
  ),
  'rugged-black': spec(
    'rugged-black',
    'Armor Rugged Case with Kickstand',
    'rugged',
    mat({ baseColor: '#1f2023', roughness: 0.85 }),
    {
      wallThicknessMm: 2.8,
      backThicknessMm: 2.0,
      screenLipMm: 1.3,
      cameraLipMm: 0.9,
      cornerBumpers: true,
      kickstand: true,
      lanyardHoles: true,
      magsafeRing: true,
    },
    ['#1f2023'],
    'Sample',
  ),
  'printed-art': spec(
    'printed-art',
    'Printed Clear Case — Sunset Blooms',
    'printed',
    mat({ baseColor: '#f6f8fa', opacity: 0.2, transmission: 0.95, roughness: 0.05, clearcoat: 1 }),
    { wallThicknessMm: 1.2, cornerBumpers: true },
    ['#ff7a59', '#7b5cff', '#ffd166'],
    'Sample',
  ),
  'metallic-edge': spec(
    'metallic-edge',
    'Electroplated Gold Edge Clear Case',
    'metallic',
    mat({ baseColor: '#f6f8fa', opacity: 0.2, transmission: 0.95, roughness: 0.12, metalness: 1, clearcoat: 1, edgeColor: '#d8b46a' }),
    { wallThicknessMm: 1.1, cameraGuard: 'covered-ring', magsafeRing: true, buttons: 'covered' },
    ['#d8b46a', '#f6f8fa'],
    'Sample',
  ),
};

const artCache = new Map<string, string>();

/**
 * Generate a demo artwork PNG (data URL) with the exact aspect of the phone's
 * back (width:height), in back-view orientation, with transparent areas.
 */
export function makeSampleArtwork(phone: Pick<PhoneSpec, 'id' | 'widthMm' | 'heightMm'>): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const hit = artCache.get(phone.id);
  if (hit) return hit;
  const W = 720;
  const H = Math.round((W * phone.heightMm) / phone.widthMm);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  // sunset disc
  const cx = W * 0.5;
  const cy = H * 0.62;
  const R = W * 0.38;
  const grad = g.createLinearGradient(0, cy - R, 0, cy + R);
  grad.addColorStop(0, '#ffd166');
  grad.addColorStop(0.5, '#ff7a59');
  grad.addColorStop(1, '#c2408f');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fill();
  // horizontal "cut" stripes through the disc (transparent gaps)
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 6; i++) {
    const y = cy + R * 0.1 + i * R * 0.15;
    g.fillRect(cx - R, y, 2 * R, 3 + i * 2.2);
  }
  g.globalCompositeOperation = 'source-over';
  // blooms
  const bloom = (x: number, y: number, r: number, c1: string, c2: string) => {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      g.fillStyle = c1;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.3, a, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = c2;
    g.beginPath();
    g.arc(x, y, r * 0.28, 0, Math.PI * 2);
    g.fill();
  };
  bloom(W * 0.22, H * 0.86, W * 0.12, '#7b5cff', '#ffd166');
  bloom(W * 0.8, H * 0.4, W * 0.1, '#ff5d8f', '#fff3b0');
  bloom(W * 0.78, H * 0.88, W * 0.07, '#ffd166', '#c2408f');
  bloom(W * 0.15, H * 0.52, W * 0.06, '#ffb4a2', '#7b5cff');
  // title, readable when looking at the back (not mirrored)
  g.fillStyle = '#ffffff';
  g.font = `800 ${Math.round(W * 0.115)}px system-ui, -apple-system, Segoe UI, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(80,20,60,0.45)';
  g.shadowBlur = 8;
  g.fillText('CASEVIEW', cx, cy);
  g.shadowBlur = 0;
  // orientation marker: back-view top-left (camera side)
  g.fillStyle = '#7b5cff';
  g.font = `700 ${Math.round(W * 0.05)}px system-ui, sans-serif`;
  g.textAlign = 'left';
  g.fillText('◤ TOP-LEFT', W * 0.06, H * 0.36);
  const url = cv.toDataURL('image/png');
  artCache.set(phone.id, url);
  return url;
}

/** All samples; the printed sample gets artwork matching `phone`'s aspect. */
export function sampleCases(phone?: Pick<PhoneSpec, 'id' | 'widthMm' | 'heightMm'>): CaseSpec[] {
  return SAMPLE_CASE_IDS.map((id) => sampleCase(id, phone));
}

export function sampleCase(id: SampleCaseId, phone?: Pick<PhoneSpec, 'id' | 'widthMm' | 'heightMm'>): CaseSpec {
  const s = SAMPLES[id];
  if (id !== 'printed-art') return s;
  const p = phone ?? { id: 'iphone-18-pro' as PhoneModelId, widthMm: 71.9, heightMm: 150 };
  const back = makeSampleArtwork(p);
  return { ...s, id: `${s.id}-${p.id}`, textures: { ...s.textures, back } };
}

/** Static list (no artwork texture) for non-browser contexts. */
export const SAMPLE_CASES: CaseSpec[] = SAMPLE_CASE_IDS.map((id) => SAMPLES[id]);
