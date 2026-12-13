/**
 * Scan orchestrator: URL -> resolve -> adapter -> images -> analysis -> CaseSpec.
 */
import { createHash } from 'node:crypto';
import type { CaseSpec, Marketplace, PhoneModelId, ScanStage } from '../src/shared/types';
import { PHONES } from '../src/data/phones';
import { MARKETPLACE_LABELS } from '../src/api/marketplace';
import { getAdapter, AdapterError, type AdapterContext, type ProductData } from './adapters';
import { analyseImage, lookFromHints, scoreCandidate, type ImageAnalysis } from './analysis';
import { ScanFailure, toScanFailure, UnsafeUrlError } from './lib/errors';
import { detectCaseHints, detectModels, type CaseHints } from './lib/models';
import { browserHeaders, BodyTooLargeError, type Net } from './lib/net';
import { resolveProductUrl } from './lib/resolve';
import type { ParsedProductUrl } from './lib/url';

export type StageFn = (stage: ScanStage, message: string) => void;

export interface ScanDeps {
  net: Net;
  renderPage?: AdapterContext['renderPage'];
}

export interface ScanUrlOptions {
  preferredModel?: PhoneModelId;
  onStage?: StageFn;
  signal?: AbortSignal;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_CANDIDATES = 8;
const CASE_WORDS =
  /(?<![\p{L}\p{N}])(case|cases|cover|casing|bumper|shell|skin|folio|sleeve|funda|capa|coque|hülle|huelle|ốp|bao da|sarung|kesing)(?![\p{L}\p{N}])|เคส|手机壳|保护壳|保護殼/iu;

export const BLOCKED_HINT = 'Marketplace blocked automated access — upload a screenshot of the product photo instead.';

export function proxiedImageUrl(u: string): string {
  return `/api/image?url=${encodeURIComponent(u)}`;
}

function hashId(prefix: string, ...parts: Array<string | Buffer>): string {
  const h = createHash('sha1');
  for (const p of parts) h.update(p);
  return `${prefix}-${h.digest('hex').slice(0, 12)}`;
}

function isModelId(v: unknown): v is PhoneModelId {
  return typeof v === 'string' && v in PHONES;
}

export function sanitizeModel(v: unknown): PhoneModelId | undefined {
  return isModelId(v) ? v : undefined;
}

function sourceLabel(m: Marketplace, region?: string, host?: string): string {
  if (m === 'generic' && host) return host.replace(/^www\./, '');
  return `${MARKETPLACE_LABELS[m]}${region && m !== 'generic' ? ` (${region.toUpperCase()})` : ''}`;
}

async function downloadImage(url: string, net: Net, referer: string | undefined, signal?: AbortSignal): Promise<Buffer | null> {
  try {
    const res = await net.request(url, {
      headers: { ...browserHeaders(undefined, 'image'), ...(referer ? { Referer: referer } : {}) },
      timeoutMs: 10_000,
      maxBytes: MAX_IMAGE_BYTES,
      signal,
    });
    const ct = res.headers.get('content-type') || '';
    if (res.status !== 200 || (!ct.startsWith('image/') && !ct.includes('octet-stream')) || ct.includes('svg')) return null;
    return res.body;
  } catch (err) {
    if (err instanceof BodyTooLargeError || err instanceof UnsafeUrlError) return null;
    if (signal?.aborted) throw err;
    return null;
  }
}

function modelNotes(det: ReturnType<typeof detectModels>, preferred?: PhoneModelId): string[] {
  const notes: string[] = [];
  if (det.compatibleModels.length) {
    notes.push(`Compatible models: ${det.compatibleModels.map((m) => PHONES[m].name).join(', ')}`);
    if (preferred && !det.compatibleModels.includes(preferred)) {
      notes.push(`Listing doesn't mention ${PHONES[preferred].name} — previewing on ${PHONES[det.suggestedModel!].name}`);
    }
  } else if (det.otherGenerations.length) {
    notes.push(`Listing mentions iPhone ${det.otherGenerations.join('/')} only — fit on iPhone 18 models is approximate`);
  } else {
    notes.push('No iPhone 18 model found in the listing title — fitted to the selected model');
  }
  return notes;
}

function describeLook(a: { style: string; features: { magsafeRing: boolean; cameraGuard: string; kickstand: boolean; lanyardHoles: boolean; cornerBumpers: boolean } }, hints: CaseHints): string {
  const parts: string[] = [];
  const styleName: Record<string, string> = {
    clear: hints.silicone ? 'clear silicone' : 'clear TPU',
    tinted: 'tinted transparent',
    frosted: 'frosted translucent',
    solid: hints.silicone ? 'silicone' : 'solid colour',
    printed: hints.clear ? 'printed clear' : 'printed artwork',
    leather: 'leather',
    rugged: 'rugged armour',
    metallic: 'chrome / electroplated',
  };
  parts.push(styleName[a.style] ?? a.style);
  if (a.features.magsafeRing) parts.push('MagSafe ring');
  parts.push(
    a.features.cameraGuard === 'slider' ? 'camera slide cover' : a.features.cameraGuard === 'covered-ring' ? 'lens ring covers' : 'raised camera lip',
  );
  if (a.features.cornerBumpers) parts.push('air-cushion corners');
  if (a.features.kickstand) parts.push('kickstand');
  if (a.features.lanyardHoles) parts.push('lanyard holes');
  return `Detected: ${parts.join(', ')}`;
}

interface BuildInput {
  id: string;
  url?: string;
  marketplace: Marketplace;
  product: Pick<ProductData, 'title' | 'brand' | 'price' | 'currency' | 'rating'>;
  imageUrls: string[];
  preferredModel?: PhoneModelId;
  text: string;
  analysis?: ImageAnalysis | null;
  notes: string[];
  baseConfidence: number;
}

function buildSpec(inp: BuildInput, hints: CaseHints, det: ReturnType<typeof detectModels>): CaseSpec {
  const model = det.suggestedModel ?? inp.preferredModel ?? 'iphone-18-pro';
  const phone = PHONES[model];
  const look = inp.analysis ?? { ...lookFromHints(hints, phone), textureBack: undefined, quality: 0, notes: [] as string[] };
  const notes = [...inp.notes, ...look.notes];
  if (hints.matched.length) notes.push(`Keywords: ${[...new Set(hints.matched)].slice(0, 8).join(', ')}`);
  notes.push(describeLook(look, hints));
  let confidence = inp.baseConfidence + 0.45 * look.quality;
  if (det.compatibleModels.length) confidence += 0.08;
  if (hints.matched.length) confidence += 0.05;
  confidence = Math.round(Math.max(0.05, Math.min(0.97, confidence)) * 100) / 100;
  const spec: CaseSpec = {
    id: inp.id,
    source: {
      url: inp.url,
      marketplace: inp.marketplace,
      title: inp.product.title,
      brand: inp.product.brand,
      price: inp.product.price,
      currency: inp.product.currency,
      rating: inp.product.rating,
      imageUrls: inp.imageUrls,
    },
    compatibleModels: det.compatibleModels,
    suggestedModel: model,
    style: look.style,
    material: look.material,
    palette: look.palette.length ? look.palette : [look.material.baseColor],
    textures: look.textureBack ? { back: look.textureBack } : {},
    features: look.features,
    confidence,
    notes,
  };
  return spec;
}

/** Choose the best image among downloaded candidates and analyse it. */
async function analyseCandidates(
  buffers: Array<{ index: number; buffer: Buffer }>,
  hints: CaseHints,
  model: PhoneModelId,
  onStage: StageFn,
  notes: string[],
): Promise<ImageAnalysis | null> {
  const phone = PHONES[model];
  const target = phone.heightMm / phone.widthMm;
  const scored = (
    await Promise.all(buffers.map((b) => scoreCandidate(b.buffer, b.index, target).catch(() => null)))
  ).filter((x): x is NonNullable<typeof x> => !!x);
  if (!scored.length) return null;
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const why = best.reasons.filter((r) => !/text/.test(r)).slice(0, 3).join(', ') || 'best available shot';
  notes.push(`Selected image ${best.index + 1}: ${why}`);
  onStage('segmenting', `Segmenting the case from image ${best.index + 1}…`);
  const buf = buffers.find((b) => b.index === best.index)!.buffer;
  try {
    return await analyseImage(buf, { phone, hints });
  } catch {
    notes.push('Could not decode the selected image');
    return null;
  }
}

export async function scanUrl(rawUrl: string, deps: ScanDeps, opts: ScanUrlOptions = {}): Promise<CaseSpec> {
  const onStage: StageFn = opts.onStage ?? (() => {});
  const preferred = sanitizeModel(opts.preferredModel);
  let parsed: ParsedProductUrl | undefined;
  let hints: CaseHints | undefined;
  try {
    onStage('resolving', 'Resolving link…');
    const resolved = await resolveProductUrl(rawUrl, deps.net, opts.signal);
    parsed = resolved.parsed;
    const label = sourceLabel(parsed.marketplace, parsed.region, parsed.host);
    const notes: string[] = [];
    if (resolved.hops) notes.push(`Expanded short link to ${label} (${resolved.hops} redirect${resolved.hops > 1 ? 's' : ''})`);

    onStage('fetching', `Fetching listing from ${label}…`);
    const adapter = getAdapter(parsed.marketplace);
    const product = await adapter.scrape(parsed, { net: deps.net, signal: opts.signal, renderPage: deps.renderPage });
    const via = product.via === 'api' ? ' via product API' : product.via === 'playwright' ? ' via headless browser' : '';
    notes.push(`Found ${product.images.length} product image${product.images.length === 1 ? '' : 's'} on ${label}${via}`);
    notes.push(...product.notes.filter((n) => /headless|API/.test(n) && !/not available/.test(n)).slice(0, 2));

    onStage('extracting', `Reading “${product.title.slice(0, 60)}${product.title.length > 60 ? '…' : ''}”`);
    const text = [product.title, ...(product.variants ?? []), product.description ?? ''].join(' \n ');
    const det = detectModels([product.title, ...(product.variants ?? [])].join(' | '), preferred);
    hints = detectCaseHints(text);
    notes.push(...modelNotes(det, preferred));
    const model = det.suggestedModel ?? preferred ?? 'iphone-18-pro';
    const looksLikeCase = CASE_WORDS.test(text);
    if (!looksLikeCase) notes.push("This listing doesn't look like a phone case — the preview may not be meaningful");

    if (!product.images.length) {
      throw new ScanFailure('no_images', 'The listing has no product images we could read.', {
        hint: 'Upload a screenshot of the product photo instead.',
      });
    }

    onStage('analyzing', `Downloading and scoring ${Math.min(product.images.length, MAX_CANDIDATES)} images…`);
    const referer = `${new URL(product.finalUrl).origin}/`;
    const candidates = product.images.slice(0, MAX_CANDIDATES);
    const buffers = (
      await Promise.all(candidates.map(async (u, index) => ({ index, buffer: await downloadImage(u, deps.net, referer, opts.signal) })))
    ).filter((b): b is { index: number; buffer: Buffer } => !!b.buffer);
    if (!buffers.length) notes.push('Product images could not be downloaded — look inferred from the listing text');
    const analysis = buffers.length ? await analyseCandidates(buffers, hints, model, onStage, notes) : null;

    onStage('fitting', `Fitting the case to ${PHONES[model].name}…`);
    const spec = buildSpec(
      {
        id: hashId('scan', parsed.url, model),
        url: parsed.url,
        marketplace: parsed.marketplace,
        product,
        imageUrls: product.images.map(proxiedImageUrl),
        preferredModel: preferred,
        text,
        analysis,
        notes,
        baseConfidence: (analysis ? 0.3 : 0.15) - (looksLikeCase ? 0 : 0.25),
      },
      hints,
      det,
    );
    onStage('done', 'Case ready');
    return spec;
  } catch (err) {
    if (err instanceof AdapterError) {
      const title = err.partial.title || parsed?.slugTitle;
      const det = title ? detectModels(title, preferred) : { compatibleModels: [], suggestedModel: preferred, otherGenerations: [] };
      const partial: Partial<CaseSpec> = {
        source: {
          url: parsed?.url,
          marketplace: parsed?.marketplace ?? 'generic',
          title: title || 'Unknown listing',
          brand: err.partial.brand,
          price: err.partial.price,
          currency: err.partial.currency,
          imageUrls: [],
        },
        compatibleModels: det.compatibleModels,
        suggestedModel: det.suggestedModel,
        notes: err.notes,
      };
      const code = err.code === 'not_found' ? 'not_found' : err.code === 'timeout' ? 'timeout' : err.code === 'no_images' ? 'no_images' : 'blocked';
      throw new ScanFailure(code, err.message, {
        hint: code === 'not_found' ? 'Check the link — the listing may have been removed.' : BLOCKED_HINT,
        partial,
      });
    }
    if (err instanceof ScanFailure) {
      if (!err.partial && parsed) {
        err.partial = {
          source: { url: parsed.url, marketplace: parsed.marketplace, title: parsed.slugTitle ?? 'Unknown listing', imageUrls: [] },
        };
      }
      throw err;
    }
    throw toScanFailure(err);
  }
}

export interface ScanImageOptions {
  title?: string;
  preferredModel?: PhoneModelId;
  onStage?: StageFn;
}

/** Analyse an uploaded product photo / screenshot. */
export async function scanUploadedImage(buffer: Buffer, opts: ScanImageOptions = {}): Promise<CaseSpec> {
  const onStage: StageFn = opts.onStage ?? (() => {});
  const preferred = sanitizeModel(opts.preferredModel);
  const title = (opts.title ?? '').trim().slice(0, 300);
  onStage('analyzing', 'Analysing your photo…');
  const det = title ? detectModels(title, preferred) : { compatibleModels: [], suggestedModel: preferred, otherGenerations: [] };
  const hints = detectCaseHints(title);
  const model = det.suggestedModel ?? preferred ?? 'iphone-18-pro';
  const notes: string[] = ['Analysed uploaded photo'];
  if (title) notes.push(...modelNotes(det, preferred));
  onStage('segmenting', 'Segmenting the case…');
  let analysis: ImageAnalysis;
  try {
    analysis = await analyseImage(buffer, { phone: PHONES[model], hints });
  } catch {
    throw new ScanFailure('invalid_url', 'Could not read that image file.', { hint: 'Upload a JPEG, PNG or WebP photo of the case.' });
  }
  onStage('fitting', `Fitting the case to ${PHONES[model].name}…`);
  const spec = buildSpec(
    {
      id: hashId('upload', buffer, model),
      marketplace: 'upload',
      product: { title: title || 'Uploaded case photo' },
      imageUrls: [],
      preferredModel: preferred,
      text: title,
      analysis,
      notes,
      baseConfidence: 0.3,
    },
    hints,
    { ...det, suggestedModel: model },
  );
  onStage('done', 'Case ready');
  return spec;
}
