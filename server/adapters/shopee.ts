import { browserHeaders } from '../lib/net';
import { shopeeImageHost, type ParsedProductUrl } from '../lib/url';
import { clean, deepFind, genericParse, mergeProduct, runChain, toNumber, finishParse } from './common';
import type { Adapter, AdapterContext, ProductData, RenderedPage } from './types';

const HASH_RE = /^[a-z0-9][a-z0-9_-]{15,}$/i;

const REGION_CURRENCY: Record<string, string> = {
  sg: 'SGD', ph: 'PHP', my: 'MYR', th: 'THB', vn: 'VND', id: 'IDR', tw: 'TWD', br: 'BRL', mx: 'MXN', co: 'COP', cl: 'CLP',
};

function hashToUrl(h: string, region?: string): string {
  if (/^https?:/.test(h)) return h;
  return shopeeImageHost(region) + h.replace(/_tn$/, '');
}

/**
 * Parse a Shopee item JSON (from api/v4/pdp/get_pc or api/v4/item/get).
 * Shopee prices are integers scaled by 100000.
 */
export function parseShopeeItemJson(json: unknown, region?: string): Partial<ProductData> | null {
  const root = json as Record<string, unknown> | null;
  if (!root || typeof root !== 'object') return null;
  const data = (root.data ?? root.item ?? root) as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') return null;
  const item = ((data.item as Record<string, unknown>) ?? data) as Record<string, unknown>;

  const title = clean(item.title ?? item.name ?? deepFind(data, ['title', 'name'], 3));
  const hashes: string[] = [];
  const productImages = (data.product_images as Record<string, unknown> | undefined)?.images;
  for (const src of [productImages, item.images]) {
    if (Array.isArray(src)) for (const h of src) if (typeof h === 'string' && HASH_RE.test(h)) hashes.push(h);
  }
  if (typeof item.image === 'string' && HASH_RE.test(item.image) && !hashes.length) hashes.push(item.image);

  const variants: string[] = [];
  const tiers = (item.tier_variations ?? deepFind(data, ['tier_variations'], 4)) as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(tiers)) {
    for (const t of tiers) {
      if (Array.isArray(t.options)) variants.push(...(t.options as unknown[]).map((o) => clean(o)).filter(Boolean));
      if (Array.isArray(t.images)) for (const h of t.images) if (typeof h === 'string' && HASH_RE.test(h)) hashes.push(h);
    }
  }
  const models = (item.models ?? data.models) as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(models)) variants.push(...models.map((m) => clean(m.name)).filter(Boolean));

  const pp = (data.product_price as { price?: { single_value?: unknown; range_min?: unknown } } | undefined)?.price;
  const priceRaw = toNumber(pp?.single_value) ?? toNumber(pp?.range_min) ?? toNumber(item.price) ?? toNumber(item.price_min);
  const price = priceRaw !== undefined && priceRaw > 0 ? (priceRaw / 100000).toFixed(2).replace(/\.00$/, '') : undefined;
  const ratingObj = (item.item_rating ?? deepFind(data, ['product_review'], 2)) as Record<string, unknown> | undefined;
  const rating = toNumber(ratingObj?.rating_star);
  const brand = clean(item.brand ?? (deepFind(data, ['brand'], 4) as unknown)) || undefined;
  const description = clean(item.description ?? deepFind(data, ['description'], 4)).slice(0, 2000) || undefined;

  if (!title && !hashes.length) return null;
  return {
    title,
    brand: brand && brand !== '0' && !/^no ?brand$/i.test(brand) ? brand : undefined,
    price,
    currency: clean(item.currency) || (region ? REGION_CURRENCY[region] : undefined),
    rating,
    images: [...new Set(hashes)].map((h) => hashToUrl(h, region)),
    variants,
    description,
  };
}

/** Shopee HTML (SSR/SEO version or rendered DOM): JSON-LD + meta, plus image hashes in markup. */
export function parseShopeeHtml(html: string, pageUrl: string, p?: ParsedProductUrl): Partial<ProductData> {
  const base = genericParse(html, pageUrl);
  const region = p?.region;
  const extra: string[] = [];
  for (const m of html.matchAll(/https?:\/\/down-[a-z]{2}\.img\.susercontent\.com\/file\/([a-z0-9_-]{16,})/gi)) {
    extra.push(hashToUrl(m[1], region));
  }
  return finishParse(mergeProduct(base, { images: extra }), pageUrl);
}

async function fetchShopeeApi(p: ParsedProductUrl, ctx: AdapterContext): Promise<Partial<ProductData> | null> {
  if (!p.ids.shopId || !p.ids.itemId) return null;
  const origin = `https://${p.host}`;
  const endpoints = [
    `${origin}/api/v4/pdp/get_pc?item_id=${p.ids.itemId}&shop_id=${p.ids.shopId}&tz_offset_minutes=480&detail_level=0`,
    `${origin}/api/v4/item/get?itemid=${p.ids.itemId}&shopid=${p.ids.shopId}`,
  ];
  let lastErr = 'no data';
  for (const ep of endpoints) {
    const res = await ctx.net.request(ep, {
      headers: {
        ...browserHeaders(p.region, 'json'),
        Referer: p.url,
        'X-Requested-With': 'XMLHttpRequest',
        'X-API-SOURCE': 'pc',
        'X-Shopee-Language': 'en',
      },
      timeoutMs: 8000,
      maxBytes: 4 * 1024 * 1024,
      signal: ctx.signal,
    });
    if (res.status !== 200) {
      lastErr = `HTTP ${res.status}`;
      continue;
    }
    let json: Record<string, unknown>;
    try {
      json = res.json();
    } catch {
      lastErr = 'non-JSON response';
      continue;
    }
    if (json.error && json.error !== 0) {
      lastErr = `error ${String(json.error)}`;
      continue;
    }
    const parsed = parseShopeeItemJson(json, p.region);
    if (parsed?.images?.length) return parsed;
  }
  throw new Error(lastErr);
}

function parseCaptured(page: RenderedPage, region?: string): Partial<ProductData> | null {
  for (const r of page.json) {
    const parsed = parseShopeeItemJson(r.body, region);
    if (parsed?.images?.length) return parsed;
  }
  return null;
}

export const shopeeAdapter: Adapter = {
  marketplace: 'shopee',
  scrape: (p, ctx) =>
    runChain(p, ctx, {
      label: `Shopee${p.region ? ` (${p.region.toUpperCase()})` : ''}`,
      parser: parseShopeeHtml,
      preFetch: () => fetchShopeeApi(p, ctx),
      captureJson: /\/api\/v4\/(pdp\/get_pc|item\/get)/,
      parseCaptured: (page) => parseCaptured(page, p.region),
    }),
};
