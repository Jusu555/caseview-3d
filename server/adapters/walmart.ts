import * as cheerio from 'cheerio';
import { clean, genericParse, mergeProduct, runChain, toNumber, finishParse } from './common';
import type { Adapter, ProductData } from './types';

type Obj = Record<string, unknown>;

/** Parse Walmart item pages via the Next.js __NEXT_DATA__ payload. */
export function parseWalmart(html: string, pageUrl: string): Partial<ProductData> {
  const $ = cheerio.load(html);
  const out: Partial<ProductData> = { images: [] };
  const nd = $('script#__NEXT_DATA__').contents().text();
  if (nd) {
    try {
      const data = JSON.parse(nd) as Obj;
      const product = ((((data.props as Obj)?.pageProps as Obj)?.initialData as Obj)?.data as Obj)?.product as Obj | undefined;
      if (product) {
        out.title = clean(product.name);
        out.brand = clean(product.brand) || undefined;
        const all = ((product.imageInfo as Obj | undefined)?.allImages ?? []) as Obj[];
        out.images = all.map((i) => i.url as string).filter(Boolean);
        const cur = ((product.priceInfo as Obj | undefined)?.currentPrice ?? {}) as Obj;
        out.price = clean(cur.priceString) || (cur.price !== undefined ? String(cur.price) : undefined);
        out.currency = clean(cur.currencyUnit) || undefined;
        out.rating = toNumber(product.averageRating);
        const crit = (product.variantCriteria ?? []) as Obj[];
        out.variants = crit.flatMap((c) => ((c.variantList ?? []) as Obj[]).map((v) => clean(v.name))).filter(Boolean);
        out.description = clean(product.shortDescription).replace(/<[^>]+>/g, ' ').slice(0, 2000) || undefined;
      }
    } catch {
      /* fall through to generic */
    }
  }
  return finishParse(mergeProduct(out, genericParse(html, pageUrl)), pageUrl);
}

export const walmartAdapter: Adapter = {
  marketplace: 'walmart',
  scrape: (p, ctx) => runChain(p, ctx, { label: 'Walmart', parser: parseWalmart, waitForSelector: 'h1' }),
};
