import * as cheerio from 'cheerio';
import { clean, genericParse, mergeProduct, runChain, finishParse } from './common';
import type { Adapter, ProductData } from './types';

/** Parse Etsy listing pages: JSON-LD Product (ImageObject list), carousel images and variation selects. */
export function parseEtsy(html: string, pageUrl: string): Partial<ProductData> {
  const $ = cheerio.load(html);
  const images: string[] = [];
  $('[data-carousel-pane] img, .listing-page-image-carousel-component img, ul.carousel-pane-list img').each((_, el) => {
    const src = $(el).attr('data-src-zoom-image') || $(el).attr('data-src') || $(el).attr('src');
    if (src) images.push(src);
  });
  const variants = $('select[id^="variation-selector"] option')
    .map((_, el) => clean($(el).text()).replace(/\s*\(.*?\)\s*$/, ''))
    .get()
    .filter((v) => v && !/^select/i.test(v));
  return finishParse(mergeProduct(genericParse(html, pageUrl), { images, variants }), pageUrl);
}

export const etsyAdapter: Adapter = {
  marketplace: 'etsy',
  scrape: (p, ctx) => runChain(p, ctx, { label: 'Etsy', parser: parseEtsy, waitForSelector: 'h1' }),
};
