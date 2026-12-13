import { browserHeaders } from '../lib/net';
import type { ParsedProductUrl } from '../lib/url';
import { clean, genericParse, runChain } from './common';
import type { Adapter, AdapterContext, ProductData } from './types';

type ShopifyProduct = {
  title?: string;
  vendor?: string;
  price?: number;
  images?: string[];
  variants?: Array<{ title?: string }>;
  description?: string;
};

/** Shopify stores expose /products/<handle>.js — cheap, structured and not blocked. */
async function tryShopify(p: ParsedProductUrl, ctx: AdapterContext): Promise<Partial<ProductData> | null> {
  const u = new URL(p.url);
  const m = u.pathname.match(/^(.*\/products\/[^/]+?)(?:\.js|\.json)?\/?$/);
  if (!m) return null;
  const res = await ctx.net.request(`${u.origin}${m[1]}.js`, {
    headers: browserHeaders(p.region, 'json'),
    timeoutMs: 6000,
    maxBytes: 2 * 1024 * 1024,
    signal: ctx.signal,
  });
  if (res.status !== 200 || !/json|javascript/.test(res.headers.get('content-type') || '')) return null;
  let j: ShopifyProduct;
  try {
    j = res.json<ShopifyProduct>();
  } catch {
    return null;
  }
  if (!j.title || !Array.isArray(j.images)) return null;
  return {
    title: clean(j.title),
    brand: clean(j.vendor) || undefined,
    price: typeof j.price === 'number' ? (j.price / 100).toFixed(2) : undefined,
    images: j.images.map((s) => (s.startsWith('//') ? 'https:' + s : s)),
    variants: (j.variants ?? []).map((v) => clean(v.title)).filter((v) => v && v !== 'Default Title'),
    description: clean((j.description ?? '').replace(/<[^>]+>/g, ' ')).slice(0, 2000) || undefined,
  };
}

export const genericAdapter: Adapter = {
  marketplace: 'generic',
  scrape: (p, ctx) =>
    runChain(p, ctx, {
      label: p.host.replace(/^www\./, ''),
      parser: genericParse,
      preFetch: () => tryShopify(p, ctx),
    }),
};
