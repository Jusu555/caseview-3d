import type { CaseSpec, CaseStyle, PhoneModelId, ScanStage } from '../shared/types';
import { PHONES } from '../data/phones';
import { MARKETPLACE_LABELS } from '../api/client';

export const STYLE_LABELS: Record<CaseStyle, string> = {
  clear: 'Clear',
  tinted: 'Tinted clear',
  frosted: 'Frosted',
  solid: 'Solid colour',
  printed: 'Printed',
  leather: 'Leather',
  rugged: 'Rugged',
  metallic: 'Metallic',
};

export const STAGE_LABELS: Record<ScanStage, string> = {
  resolving: 'Opening the link',
  fetching: 'Fetching the listing',
  extracting: 'Reading product details',
  analyzing: 'Analysing the photos',
  segmenting: 'Isolating the case',
  fitting: 'Fitting it to your phone',
  done: 'Ready',
};

export const STAGE_ORDER: ScanStage[] = ['resolving', 'fetching', 'extracting', 'analyzing', 'segmenting', 'fitting', 'done'];

export const STORE_NAMES = ['Amazon', 'Shopee', 'Lazada', 'AliExpress', 'Temu', 'Tokopedia', 'eBay', 'Walmart', 'Etsy'];

/** Short, plain-language feature list for a case. */
export function featureList(spec: CaseSpec): string[] {
  const f = spec.features;
  const out: string[] = [];
  if (f.magsafeRing) out.push('MagSafe ring');
  if (f.cameraGuard === 'raised-lip') out.push('Raised camera lip');
  if (f.cameraGuard === 'covered-ring') out.push('Camera ring cover');
  if (f.cameraGuard === 'slider') out.push('Sliding camera cover');
  if (f.kickstand) out.push('Kickstand');
  if (f.cornerBumpers) out.push('Reinforced corners');
  if (f.screenLipMm >= 1) out.push('Raised screen lip');
  if (f.lanyardHoles) out.push('Lanyard holes');
  if (f.wallThicknessMm >= 2.5) out.push('Heavy-duty walls');
  else if (f.wallThicknessMm <= 1.1) out.push('Slim profile');
  out.push(f.buttons === 'covered' ? 'Covered buttons' : 'Open button cut-outs');
  return out;
}

/** One-line description used under gallery tiles. */
export function styleLine(spec: CaseSpec): string {
  const bits = [STYLE_LABELS[spec.style]];
  const feats = featureList(spec).filter((x) => !/buttons|cut-outs|Slim profile/.test(x));
  if (feats[0]) bits.push(feats[0]);
  return bits.join(' · ');
}

export function storeLabel(spec: CaseSpec): string {
  if (spec.source.brand === 'CaseView Demo') return 'CaseView demo';
  return MARKETPLACE_LABELS[spec.source.marketplace] ?? 'Online shop';
}

export function priceText(spec: CaseSpec): string | null {
  const p = spec.source.price?.trim();
  if (!p) return null;
  if (/^[\d.,\s]+$/.test(p) && spec.source.currency) return `${spec.source.currency} ${p}`;
  return p;
}

export type FitCheck =
  | { kind: 'fits'; label: string }
  | { kind: 'unknown'; label: string }
  | { kind: 'mismatch'; label: string; target: PhoneModelId };

export function fitCheck(spec: CaseSpec, phoneId: PhoneModelId): FitCheck {
  const compat = spec.compatibleModels ?? [];
  const name = PHONES[phoneId].name;
  if (!compat.length) return { kind: 'unknown', label: `The listing doesn’t name a model — check it fits ${name} before you buy.` };
  if (compat.includes(phoneId)) return { kind: 'fits', label: `Fits ${name}` };
  const target = spec.suggestedModel && compat.includes(spec.suggestedModel) ? spec.suggestedModel : compat[0];
  return { kind: 'mismatch', label: `This listing is for ${PHONES[target].name}`, target };
}
