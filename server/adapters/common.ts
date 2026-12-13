/**
 * Shared parsing helpers + the direct-fetch -> headless-browser -> error strategy chain.
 */
import * as cheerio from 'cheerio';
import { UnsafeUrlError } from '../lib/errors';
import { browserHeaders } from '../lib/net';
import { parseProductUrl, type ParsedProductUrl } from '../lib/url';
import {
  AdapterError,
  type AdapterContext,
  type AdapterResult,
  type HtmlParser,
  type ProductData,
  type RenderedPage,
} from './types';

export type CheerioRoot = ReturnType<typeof cheerio.load>;

// ---------------------------------------------------------------------------
// Text / JSON utilities
// ---------------------------------------------------------------------------

export function clean(s: unknown): string {
  if (typeof s !== 'string') return '';
  return s.replace(/\s+/g, ' ').trim();
}

/** Decode the most common HTML/JS escapes that appear in embedded data. */
export function decodeEscapes(s: string): string {
  return s
    .replace(/\\u002[Ff]/g, '/')
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Extract a balanced JSON object/array starting at the first '{' or '[' at/after `from`.
 * Handles strings and escapes. Returns the raw substring or null.
 */
export function extractBalanced(src: string, from: number): string | null {
  let i = from;
  while (i < src.length && src[i] !== '{' && src[i] !== '[') i++;
  if (i >= src.length) return null;
  const open = src[i];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr: string | null = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (inStr) {
      if (c === '\\') j++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'") inStr = c;
    else if (c === open || c === '{' || c === '[') depth++;
    else if (c === close || c === '}' || c === ']') {
      depth--;
      if (depth === 0) return src.slice(i, j + 1);
    }
  }
  return null;
}

/** Find `marker` in src and JSON.parse the balanced object after it. */
export function extractJsonAfter<T = unknown>(src: string, marker: string | RegExp): T | null {
  let idx: number;
  if (typeof marker === 'string') {
    idx = src.indexOf(marker);
    if (idx < 0) return null;
    idx += marker.length;
  } else {
    const m = marker.exec(src);
    if (!m) return null;
    idx = m.index + m[0].length;
  }
  const raw = extractBalanced(src, idx);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Depth-first search for the first value under any of `keys`. */
export function deepFind(obj: unknown, keys: string[], maxDepth = 8): unknown {
  const seen = new Set<unknown>();
  const walk = (o: unknown, d: number): unknown => {
    if (!o || typeof o !== 'object' || d > maxDepth || seen.has(o)) return undefined;
    seen.add(o);
    const rec = o as Record<string, unknown>;
    for (const k of keys) if (rec[k] !== undefined && rec[k] !== null && rec[k] !== '') return rec[k];
    for (const v of Object.values(rec)) {
      const r = walk(v, d + 1);
      if (r !== undefined) return r;
    }
    return undefined;
  };
  return walk(obj, 0);
}

export function toNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = parseFloat(v.replace(/,/g, ''));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

const SYMBOL_CURRENCY: Array<[RegExp, string]> = [
  [/S\$/, 'SGD'],
  [/A\$|AU\$/, 'AUD'],
  [/C\$|CA\$/, 'CAD'],
  [/US\$/, 'USD'],
  [/₱|PHP/, 'PHP'],
  [/RM\s?\d|MYR/, 'MYR'],
  [/Rp\s?\d|IDR/, 'IDR'],
  [/฿|THB/, 'THB'],
  [/₫|VND|đ\b/, 'VND'],
  [/£|GBP/, 'GBP'],
  [/€|EUR/, 'EUR'],
  [/₹|INR/, 'INR'],
  [/¥|JPY/, 'JPY'],
  [/NT\$|TWD/, 'TWD'],
  [/R\$|BRL/, 'BRL'],
  [/\$|USD/, 'USD'],
];

export function currencyFromPrice(price: string | undefined, fallback?: string): string | undefined {
  if (!price) return fallback;
  for (const [re, cur] of SYMBOL_CURRENCY) if (re.test(price)) return cur;
  return fallback;
}

// ---------------------------------------------------------------------------
// Image URL handling
// ---------------------------------------------------------------------------

/** Upgrade marketplace CDN image URLs to the highest available resolution. */
export function upgradeImageUrl(raw: string): string {
  let u = decodeEscapes(raw.trim());
  if (u.startsWith('//')) u = 'https:' + u;
  let url: URL;
  try {
    url = new URL(u);
  } catch {
    return u;
  }
  const h = url.hostname;
  if (/media-amazon\.com|ssl-images-amazon\.com|images-amazon\.com/.test(h)) {
    // .../I/71abcXYZ._AC_SX679_.jpg -> .../I/71abcXYZ.jpg
    url.pathname = url.pathname.replace(/\._[^/]*_\.(jpe?g|png|webp|gif)$/i, '.$1');
    url.search = '';
  } else if (/susercontent\.com|cf\.shopee\./.test(h)) {
    url.pathname = url.pathname.replace(/_tn$/, '');
  } else if (/lazcdn\.com|slatic\.net|alicdn\.com|aliexpress-media\.com|ae\d+\.alicdn/.test(h)) {
    // abc.jpg_720x720q80.jpg_.webp -> abc.jpg
    url.pathname = url.pathname.replace(/(\.(?:jpe?g|png|webp|avif))_[^/]*$/i, '$1');
  } else if (/kwcdn\.com/.test(h)) {
    url.search = '';
  } else if (/ebayimg\.com/.test(h)) {
    url.pathname = url.pathname.replace(/\/s-l\d+\.(jpe?g|png|webp)$/i, '/s-l1600.$1');
  } else if (/etsystatic\.com/.test(h)) {
    url.pathname = url.pathname.replace(/\/il_[0-9a-zN]+x[0-9a-zN]+\./, '/il_fullxfull.');
  } else if (/walmartimages\.com/.test(h)) {
    url.search = '';
  } else if (/tokopedia\.net/.test(h)) {
    url.pathname = url.pathname.replace(/\/cache\/\d+(?:-square)?\//, '/cache/900/');
  } else if (/cdn\.shopify\.com|\/cdn\/shop\//.test(h + url.pathname)) {
    url.searchParams.delete('width');
    url.searchParams.delete('height');
    url.pathname = url.pathname.replace(/_(\d+x\d*|\d*x\d+|small|medium|large|grande|compact)(?=\.(jpe?g|png|webp))/i, '');
  }
  return url.toString();
}

/** Filter, upgrade and de-duplicate image URLs (keeps order). */
export function normaliseImages(urls: Array<string | undefined | null>, base?: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of urls) {
    if (!raw || typeof raw !== 'string') continue;
    let s = raw.trim();
    if (!s || s.startsWith('data:') || s.startsWith('blob:')) continue;
    try {
      s = new URL(decodeEscapes(s), base).toString();
    } catch {
      continue;
    }
    if (!/^https?:/i.test(s)) continue;
    if (/\.svg(\?|$)|(^|[/_.-])(sprites?|logos?|icons?|favicon|placeholder|transparent-pixel|grey-pixel|spacer|loading|badges?|avatars?|1x1)([/_.-]|$)/i.test(s)) continue;
    const up = upgradeImageUrl(s);
    const key = up.replace(/^https?:/, '').replace(/\?.*$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(up);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Generic structured data
// ---------------------------------------------------------------------------

function jsonLdImages(img: unknown): string[] {
  if (!img) return [];
  if (typeof img === 'string') return [img];
  if (Array.isArray(img)) return img.flatMap(jsonLdImages);
  if (typeof img === 'object') {
    const o = img as Record<string, unknown>;
    return jsonLdImages(o.contentUrl ?? o.contentURL ?? o.url);
  }
  return [];
}

/** Parse all JSON-LD blocks and return Product data (first Product wins). */
export function parseJsonLd($: CheerioRoot): Partial<ProductData> {
  const out: Partial<ProductData> = {};
  const products: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const txt = $(el).contents().text();
    let data: unknown;
    try {
      data = JSON.parse(txt.trim());
    } catch {
      try {
        data = JSON.parse(txt.trim().replace(/[\u0000-\u001f]+/g, ' '));
      } catch {
        return;
      }
    }
    const queue: unknown[] = [data];
    while (queue.length) {
      const item = queue.shift();
      if (!item || typeof item !== 'object') continue;
      if (Array.isArray(item)) {
        queue.push(...item);
        continue;
      }
      const rec = item as Record<string, unknown>;
      if (rec['@graph']) queue.push(rec['@graph']);
      const type = rec['@type'];
      const types = Array.isArray(type) ? type : [type];
      if (types.some((t) => t === 'Product' || t === 'ProductGroup' || t === 'IndividualProduct')) products.push(rec);
    }
  });
  const p = products[0];
  if (!p) return out;
  out.title = clean(p.name);
  const brand = p.brand as unknown;
  out.brand = clean(typeof brand === 'string' ? brand : (brand as Record<string, unknown> | undefined)?.name) || undefined;
  out.description = clean(p.description).slice(0, 2000) || undefined;
  out.images = products.flatMap((x) => jsonLdImages(x.image));
  const offersRaw = p.offers ?? (p.hasVariant as Record<string, unknown>[] | undefined)?.[0]?.offers;
  const offer = (Array.isArray(offersRaw) ? offersRaw[0] : offersRaw) as Record<string, unknown> | undefined;
  if (offer) {
    const price = offer.price ?? offer.lowPrice ?? (offer.priceSpecification as Record<string, unknown> | undefined)?.price;
    if (price !== undefined) out.price = String(price);
    out.currency = clean(offer.priceCurrency) || undefined;
  }
  const rating = (p.aggregateRating as Record<string, unknown> | undefined)?.ratingValue;
  out.rating = toNumber(rating);
  if (Array.isArray(p.hasVariant)) {
    out.variants = (p.hasVariant as Record<string, unknown>[]).map((v) => clean(v.name)).filter(Boolean);
  }
  return out;
}

export function parseMeta($: CheerioRoot): Partial<ProductData> {
  const meta = (k: string) => clean($(`meta[property="${k}"]`).attr('content') ?? $(`meta[name="${k}"]`).attr('content'));
  const images: string[] = [];
  $('meta[property="og:image"], meta[property="og:image:secure_url"], meta[name="twitter:image"], meta[property="twitter:image"], meta[name="twitter:image:src"]').each(
    (_, el) => {
      const c = $(el).attr('content');
      if (c) images.push(c);
    },
  );
  const price = meta('product:price:amount') || meta('og:price:amount');
  return {
    title: meta('og:title') || meta('twitter:title') || clean($('title').first().text()),
    description: meta('og:description') || meta('description') || undefined,
    images,
    price: price || undefined,
    currency: meta('product:price:currency') || meta('og:price:currency') || undefined,
    brand: meta('product:brand') || meta('og:brand') || undefined,
  };
}

/** Largest <img> elements on the page (by declared size / srcset), excluding obvious chrome. */
export function largestImages($: CheerioRoot, limit = 8): string[] {
  const cands: Array<{ src: string; area: number }> = [];
  $('img').each((_, el) => {
    const $el = $(el);
    const srcset = $el.attr('srcset') || $el.attr('data-srcset');
    let src = $el.attr('data-zoom-image') || $el.attr('data-large') || $el.attr('data-src') || $el.attr('src');
    let area = (Number($el.attr('width')) || 0) * (Number($el.attr('height')) || 0);
    if (srcset) {
      const parts = srcset
        .split(',')
        .map((p) => p.trim().split(/\s+/))
        .map(([u, w]) => ({ u, w: parseInt(w || '0', 10) || 0 }))
        .sort((a, b) => b.w - a.w);
      if (parts[0]?.u) {
        src = parts[0].u;
        area = Math.max(area, parts[0].w * parts[0].w);
      }
    }
    if (!src) return;
    const alt = ($el.attr('alt') || '').toLowerCase();
    if (/logo|icon|avatar|flag|payment/.test(alt)) return;
    if (area && area < 150 * 150) return;
    cands.push({ src, area: area || 200 * 200 });
  });
  cands.sort((a, b) => b.area - a.area);
  return cands.slice(0, limit).map((c) => c.src);
}

/** Merge partial product records; earlier sources win for scalar fields, images are concatenated. */
export function mergeProduct(...parts: Array<Partial<ProductData> | null | undefined>): Partial<ProductData> {
  const out: Partial<ProductData> = { images: [] };
  for (const p of parts) {
    if (!p) continue;
    if (!out.title && p.title) out.title = p.title;
    if (!out.brand && p.brand) out.brand = p.brand;
    if (!out.price && p.price) out.price = p.price;
    if (!out.currency && p.currency) out.currency = p.currency;
    if (out.rating === undefined && p.rating !== undefined && Number.isFinite(p.rating)) out.rating = p.rating;
    if (!out.description && p.description) out.description = p.description;
    if (p.images?.length) out.images!.push(...p.images);
    if (p.variants?.length) out.variants = [...(out.variants ?? []), ...p.variants];
  }
  if (out.variants) out.variants = [...new Set(out.variants.map(clean).filter(Boolean))].slice(0, 60);
  return out;
}

/** Final step for marketplace parsers: resolve/upgrade/dedupe images and tidy the title. */
export function finishParse(d: Partial<ProductData>, pageUrl: string): Partial<ProductData> {
  return {
    ...d,
    title: cleanTitle(d.title) || undefined,
    images: normaliseImages(d.images ?? [], pageUrl),
    currency: d.currency ?? currencyFromPrice(d.price),
  };
}

/** Strip marketplace boilerplate from page titles. */
export function cleanTitle(t: string | undefined): string {
  return clean(t)
    .replace(/^Amazon\.[a-z.]+\s*:\s*/i, '')
    .replace(/\s*[|:-]\s*(Amazon\.[a-z.]+|Shopee [A-Za-z]+|Lazada[A-Za-z .]*|AliExpress|Temu|Tokopedia|eBay|Walmart\.com|Etsy)\s*$/i, '')
    .replace(/^Buy\s+/i, '')
    .trim();
}

export function genericParse(html: string, pageUrl: string): Partial<ProductData> {
  const $ = cheerio.load(html);
  const ld = parseJsonLd($);
  const meta = parseMeta($);
  const h1 = clean($('h1').first().text());
  const merged = mergeProduct(ld, { ...meta, title: ld.title ? undefined : meta.title || h1 }, { images: largestImages($) });
  merged.title = cleanTitle(merged.title);
  merged.images = normaliseImages(merged.images ?? [], pageUrl);
  if (!merged.currency) merged.currency = currencyFromPrice(merged.price);
  return merged;
}

// ---------------------------------------------------------------------------
// Block detection + strategy chain
// ---------------------------------------------------------------------------

const BLOCK_PATTERNS: RegExp[] = [
  /validateCaptcha|Robot Check|Type the characters you see|automated access to Amazon/i,
  /awsWafCookieDomainList|gokuProps|challenge\.js/i,
  /captcha-delivery\.com|datadome/i,
  /px-captcha|Robot or human\?|perimeterx/i,
  /_____tmd_____|\/punish\?|x5secdata|baxia-dialog|nc_1_n1z|slide to verify/i,
  /Pardon Our Interruption|splashui\/challenge/i,
  /cf-browser-verification|cf_chl_opt|Just a moment\.\.\.|Attention Required! \| Cloudflare/i,
  /Access Denied<\/title>|<title>Access denied|Request unsuccessful\. Incapsula/i,
  /verify you are a human|are you a robot|unusual traffic/i,
];

export function detectBlock(status: number, html: string): string | null {
  if (status === 403 || status === 429) return `HTTP ${status}`;
  if (status === 503 && /captcha|robot|automated/i.test(html)) return 'captcha page';
  for (const re of BLOCK_PATTERNS) if (re.test(html.slice(0, 200_000))) return 'bot-check page';
  if (status === 202 && html.length < 5000) return 'challenge page';
  return null;
}

export function isUsable(d: Partial<ProductData> | null | undefined): boolean {
  return !!d && !!d.images && d.images.length > 0 && !!d.title && !isBoilerplateTitle(d.title);
}

const BOILERPLATE_TITLE =
  /^(amazon(\.[a-z.]+)?|shopee( [a-z]+)?|lazada( [a-z]+)?|aliexpress|temu|tokopedia|ebay|walmart(\.com)?|etsy|error|error page|page not found|not found|404.*|access denied|sign in|log ?in|robot check)$|cheaper, faster on shopee|online shopping (for|in|mall)|\|\s*log ?in\b|^log ?in\s*\||captcha|just a moment|security check|pardon our interruption|verify (that )?you are (a )?human/i;

/** Titles that are site chrome (home/login/error pages), not product names. */
export function isBoilerplateTitle(t: string | undefined): boolean {
  const c = cleanTitle(t);
  return !c || c.length < 4 || BOILERPLATE_TITLE.test(c);
}

/** True if we were redirected away from the product (e.g. to a home or login page). */
export function lostProductPage(p: ParsedProductUrl, finalUrl: string): boolean {
  if (!Object.keys(p.ids).length) return false;
  try {
    const f = parseProductUrl(finalUrl);
    return f.marketplace === p.marketplace && !Object.keys(f.ids).length;
  } catch {
    return true;
  }
}

function dropBoilerplate(d: Partial<ProductData>): Partial<ProductData> {
  return isBoilerplateTitle(d.title) ? { ...d, title: undefined } : d;
}

export interface ChainOptions {
  /** URL to fetch (defaults to p.url). */
  fetchUrl?: string;
  parser: HtmlParser;
  /** Extra fast paths tried before HTML (e.g. Shopee JSON API). Return null to continue. */
  preFetch?: () => Promise<Partial<ProductData> | null>;
  /** Parse JSON responses captured by the headless browser. */
  parseCaptured?: (page: RenderedPage) => Partial<ProductData> | null;
  captureJson?: RegExp;
  waitForSelector?: string;
  label: string;
}

/**
 * Strategy chain: (a) direct fetch with browser headers, (b) headless Chromium when blocked
 * and Playwright is available, (c) AdapterError('blocked') with whatever partial data we got.
 */
export async function runChain(p: ParsedProductUrl, ctx: AdapterContext, opts: ChainOptions): Promise<AdapterResult> {
  const notes: string[] = [];
  const url = opts.fetchUrl ?? p.url;
  let partial: Partial<ProductData> = { title: p.slugTitle, images: [] };
  let blockReason: string | null = null;
  let notFound = false;

  if (opts.preFetch) {
    try {
      const pre = await opts.preFetch();
      if (pre && isUsable(pre)) {
        return finalise(pre, 'api', url, notes);
      }
      if (pre) partial = mergeProduct(pre, partial);
    } catch (err) {
      if (err instanceof UnsafeUrlError) throw err;
      notes.push(`${opts.label} API unavailable (${(err as Error).message || 'error'})`);
    }
  }

  let finalUrl = url;
  try {
    const res = await ctx.net.request(url, {
      headers: browserHeaders(p.region, 'html'),
      timeoutMs: 12_000,
      maxBytes: 8 * 1024 * 1024,
      signal: ctx.signal,
    });
    finalUrl = res.url;
    const html = res.text();
    if (res.status === 404 || res.status === 410) notFound = true;
    blockReason = detectBlock(res.status, html);
    if (!blockReason && !notFound && lostProductPage(p, res.url)) blockReason = 'redirected away from the product page';
    if (!blockReason && !notFound) {
      const parsed = dropBoilerplate(opts.parser(html, res.url, p));
      if (isUsable(parsed)) return finalise(mergeProduct(parsed, partial), 'direct', finalUrl, notes);
      partial = mergeProduct(parsed, partial);
      blockReason = parsed.title ? 'no images in page HTML (client-side rendered)' : 'empty page';
    }
  } catch (err) {
    if (err instanceof UnsafeUrlError) throw err;
    if (ctx.signal?.aborted) throw err;
    blockReason = (err as Error)?.name === 'TimeoutError' ? 'timeout' : 'network error';
  }

  if (notFound && !partial.title) {
    throw new AdapterError('not_found', `${opts.label} says this listing doesn't exist (404).`, partial, notes);
  }

  notes.push(`Direct fetch from ${opts.label}: ${blockReason ?? 'no data'}`);

  if (ctx.renderPage) {
    try {
      const page = await ctx.renderPage(url, {
        region: p.region,
        captureJson: opts.captureJson,
        waitForSelector: opts.waitForSelector,
        signal: ctx.signal,
      });
      if (page) {
        const lost = lostProductPage(p, page.url);
        const pageBlock = detectBlock(200, page.html) ?? (lost ? 'redirected away from the product page (login/home)' : null);
        const fromJson = opts.parseCaptured?.(page) ?? null;
        const fromHtml = pageBlock ? null : dropBoilerplate(opts.parser(page.html, page.url, p));
        const merged = mergeProduct(fromJson, fromHtml, partial);
        if (isUsable(merged)) {
          notes.push('Rendered the page with headless Chromium');
          return finalise(merged, 'playwright', page.url, notes);
        }
        partial = merged;
        notes.push(`Headless browser: ${pageBlock ?? 'no product images found'}`);
      }
    } catch (err) {
      if (err instanceof UnsafeUrlError) throw err;
      notes.push('Headless browser fallback failed');
    }
  } else {
    notes.push('Headless browser fallback not available');
  }

  if (blockReason === 'timeout') {
    throw new AdapterError('timeout', `${opts.label} took too long to respond.`, partial, notes);
  }
  throw new AdapterError(
    'blocked',
    `${opts.label} blocked automated access to this listing.`,
    { ...partial, images: [] },
    notes,
  );
}

function finalise(d: Partial<ProductData>, via: AdapterResult['via'], finalUrl: string, notes: string[]): AdapterResult {
  return {
    title: cleanTitle(d.title) || 'Untitled listing',
    brand: d.brand,
    price: d.price,
    currency: d.currency ?? currencyFromPrice(d.price),
    rating: d.rating,
    images: normaliseImages(d.images ?? [], finalUrl).slice(0, 24),
    variants: d.variants,
    description: d.description,
    via,
    finalUrl,
    notes,
  };
}
