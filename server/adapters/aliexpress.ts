import { clean, decodeEscapes, deepFind, extractJsonAfter, genericParse, mergeProduct, runChain, toNumber, finishParse } from './common';
import type { Adapter, ProductData } from './types';

type Obj = Record<string, unknown>;

/** Parse AliExpress item pages: window.runParams (imageModule.imagePathList, titleModule.subject) or inline JSON. */
export function parseAliExpress(html: string, pageUrl: string): Partial<ProductData> {
  // runParams is a JS literal (`{ data: {...} }` with an unquoted key), so grab the inner JSON first.
  const inner = extractJsonAfter<Obj>(html, /window\.runParams\s*=\s*\{\s*["']?data["']?\s*:\s*/);
  const runParams = inner ? null : extractJsonAfter<Obj>(html, /window\.runParams\s*=\s*/);
  const data = (inner ?? (runParams?.data as Obj | undefined) ?? runParams) as Obj | null;
  const out: Partial<ProductData> = { images: [] };
  if (data) {
    const imgs = deepFind(data, ['imagePathList'], 5);
    if (Array.isArray(imgs)) out.images!.push(...imgs.filter((x): x is string => typeof x === 'string'));
    out.title = clean(deepFind(data, ['subject'], 5));
    out.brand = clean(deepFind(data, ['storeName'], 5)) || undefined;
    const price = deepFind(data, ['formatedActivityPrice', 'formatedPrice', 'formattedPrice'], 6);
    out.price = clean(price) || undefined;
    out.currency = clean(deepFind(data, ['currencyCode'], 6)) || undefined;
    out.rating = toNumber(deepFind(data, ['averageStar', 'averageStarRate', 'evarageStar'], 6));
    const skuProps = deepFind(data, ['productSKUPropertyList', 'skuProperties'], 6);
    if (Array.isArray(skuProps)) {
      out.variants = (skuProps as Obj[]).flatMap((pr) =>
        ((pr.skuPropertyValues ?? []) as Obj[]).map((v) => clean(v.propertyValueDisplayName ?? v.propertyValueName)),
      );
      for (const pr of skuProps as Obj[]) {
        for (const v of (pr.skuPropertyValues ?? []) as Obj[]) {
          if (typeof v.skuPropertyImagePath === 'string') out.images!.push(v.skuPropertyImagePath);
        }
      }
    }
  }
  // Newer SSR pages embed the same keys without runParams.
  if (!out.images!.length) {
    const list = extractJsonAfter<string[]>(html, /"imagePathList"\s*:\s*/);
    if (Array.isArray(list)) out.images!.push(...list);
  }
  if (!out.title) {
    const m = html.match(/"subject"\s*:\s*"((?:[^"\\]|\\.)+)"/);
    if (m) out.title = clean(decodeEscapes(m[1]));
  }
  return finishParse(mergeProduct(out, genericParse(html, pageUrl)), pageUrl);
}

export const aliexpressAdapter: Adapter = {
  marketplace: 'aliexpress',
  scrape: (p, ctx) => runChain(p, ctx, { label: 'AliExpress', parser: parseAliExpress, waitForSelector: 'h1' }),
};
