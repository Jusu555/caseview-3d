import { clean, decodeEscapes, deepFind, extractJsonAfter, genericParse, mergeProduct, runChain, finishParse } from './common';
import type { Adapter, ProductData } from './types';

/** Parse Temu goods pages: window.rawData store + kwcdn product image URLs. */
export function parseTemu(html: string, pageUrl: string): Partial<ProductData> {
  const raw = extractJsonAfter<Record<string, unknown>>(html, /window\.rawData\s*=\s*/);
  const out: Partial<ProductData> = { images: [] };
  if (raw) {
    out.title = clean(deepFind(raw, ['goodsName', 'goods_name'], 8));
    const gallery = deepFind(raw, ['gallery'], 8);
    if (Array.isArray(gallery)) {
      for (const g of gallery as Array<Record<string, unknown> | string>) {
        const u = typeof g === 'string' ? g : (g.url ?? g.imgUrl);
        if (typeof u === 'string') out.images!.push(u);
      }
    }
  }
  for (const m of html.matchAll(/https?:(?:\\?\/){2}img\.kwcdn\.com(?:\\?\/)product(?:\\?\/)[^"'\s\\<>)]+(?:\\\/[^"'\s\\<>)]+)*/g)) {
    out.images!.push(decodeEscapes(m[0]));
  }
  return finishParse(mergeProduct(out, genericParse(html, pageUrl)), pageUrl);
}

export const temuAdapter: Adapter = {
  marketplace: 'temu',
  scrape: (p, ctx) => runChain(p, ctx, { label: 'Temu', parser: parseTemu }),
};
