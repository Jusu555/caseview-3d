import { clean, deepFind, extractJsonAfter, genericParse, mergeProduct, runChain, toNumber, finishParse } from './common';
import type { Adapter, ProductData } from './types';

type Obj = Record<string, unknown>;

function galleryImages(g: unknown): string[] {
  const out: string[] = [];
  if (!g || typeof g !== 'object') return out;
  const lists = Array.isArray(g) ? [g] : Object.values(g as Obj);
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const it of list as Obj[]) {
      const src = (it?.src ?? it?.poster ?? it?.url) as string | undefined;
      if (typeof src === 'string' && (it.type === undefined || it.type === 'img' || it.type === 'image')) out.push(src);
    }
  }
  return out;
}

/** Parse Lazada PDP: window.__moduleData__ / pdp JSON (skuGalleries), JSON-LD and meta. */
export function parseLazada(html: string, pageUrl: string): Partial<ProductData> {
  const module =
    extractJsonAfter<Obj>(html, /__moduleData__\s*=\s*/) ??
    extractJsonAfter<Obj>(html, /window\.LZD_RETCODE_PAGEDATA\s*=\s*/) ??
    extractJsonAfter<Obj>(html, /var\s+__moduleData__\s*=\s*/);
  const fields = (deepFind(module, ['fields'], 4) as Obj | undefined) ?? undefined;
  let fromModule: Partial<ProductData> = {};
  if (fields) {
    const product = (fields.product ?? {}) as Obj;
    const skuInfos = (fields.skuInfos ?? {}) as Record<string, Obj>;
    const firstSku = skuInfos['0'] ?? Object.values(skuInfos)[0];
    const priceObj = (firstSku?.price as Obj | undefined)?.salePrice as Obj | undefined;
    const variants: string[] = [];
    const props = (fields.productOption as Obj | undefined)?.skuBase as Obj | undefined;
    const propList = (props?.properties ?? []) as Obj[];
    for (const pr of propList) for (const v of (pr.values ?? []) as Obj[]) if (v.name) variants.push(clean(v.name));
    const review = (fields.review ?? {}) as Obj;
    fromModule = {
      title: clean(product.title ?? deepFind(fields, ['pdt_name', 'title'], 3)),
      brand: clean((product.brand as Obj | undefined)?.name ?? deepFind(fields, ['brandName'], 4)) || undefined,
      images: galleryImages(fields.skuGalleries),
      price: clean(priceObj?.text ?? priceObj?.value) || undefined,
      currency: clean(deepFind(fields, ['currencyCode', 'currency'], 4)) || undefined,
      rating: toNumber((review.ratings as Obj | undefined)?.average ?? deepFind(review, ['averageRating', 'average'], 3)),
      variants,
      description: clean(product.desc ?? product.highlights).replace(/<[^>]+>/g, ' ').slice(0, 2000) || undefined,
    };
  }
  // Newer markup: "skuGalleries":{...} inline anywhere.
  if (!fromModule.images?.length) {
    const sg = extractJsonAfter<Obj>(html, /"skuGalleries"\s*:\s*/);
    if (sg) fromModule.images = galleryImages(sg);
  }
  const generic = genericParse(html, pageUrl);
  const merged = mergeProduct(fromModule, generic);
  // Lazada brand placeholder
  if (merged.brand && /^no ?brand$/i.test(merged.brand)) merged.brand = undefined;
  return finishParse(merged, pageUrl);
}

export const lazadaAdapter: Adapter = {
  marketplace: 'lazada',
  scrape: (p, ctx) =>
    runChain(p, ctx, {
      label: `Lazada${p.region ? ` (${p.region.toUpperCase()})` : ''}`,
      parser: parseLazada,
      waitForSelector: '.pdp-mod-product-badge-title, h1',
    }),
};
