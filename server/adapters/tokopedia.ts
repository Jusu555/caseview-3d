import { decodeEscapes, genericParse, mergeProduct, runChain, finishParse } from './common';
import type { Adapter, ProductData } from './types';

/** Parse Tokopedia PDP: JSON-LD/meta plus Apollo-cache "urlMaxRes" picture entries. */
export function parseTokopedia(html: string, pageUrl: string): Partial<ProductData> {
  const images: string[] = [];
  for (const m of html.matchAll(/"url(?:MaxRes|Original|_max_res)"\s*:\s*"(https?:[^"]+)"/gi)) images.push(decodeEscapes(m[1]));
  const variants: string[] = [];
  for (const m of html.matchAll(/"variantOptionName"\s*:\s*"([^"]+)"/g)) variants.push(m[1]);
  return finishParse(mergeProduct({ images, variants }, genericParse(html, pageUrl)), pageUrl);
}

export const tokopediaAdapter: Adapter = {
  marketplace: 'tokopedia',
  scrape: (p, ctx) => runChain(p, ctx, { label: 'Tokopedia', parser: parseTokopedia, waitForSelector: 'h1' }),
};
