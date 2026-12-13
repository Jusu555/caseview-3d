import * as cheerio from 'cheerio';
import { clean, genericParse, mergeProduct, runChain, finishParse } from './common';
import type { Adapter, ProductData } from './types';

/** Parse eBay item pages: image carousel (data-zoom-src), title, price, JSON-LD. */
export function parseEbay(html: string, pageUrl: string): Partial<ProductData> {
  const $ = cheerio.load(html);
  const images: string[] = [];
  $('.ux-image-carousel-item img, .ux-image-filmstrip-carousel-item img, #icImg').each((_, el) => {
    const src = $(el).attr('data-zoom-src') || $(el).attr('data-src') || $(el).attr('src');
    if (src) images.push(src);
  });
  const title = clean($('h1.x-item-title__mainTitle').text()) || clean($('#itemTitle').text()).replace(/^Details about\s*/i, '');
  const price = clean($('.x-price-primary').first().text()) || clean($('#prcIsum').text()) || undefined;
  const variants = $('select.x-msku__select-box option, select[id^="msku-sel"] option')
    .map((_, el) => clean($(el).text()))
    .get()
    .filter((v) => v && !/^- ?select/i.test(v) && !/^select$/i.test(v));
  return finishParse(mergeProduct({ title, price, images, variants }, genericParse(html, pageUrl)), pageUrl);
}

export const ebayAdapter: Adapter = {
  marketplace: 'ebay',
  scrape: (p, ctx) => runChain(p, ctx, { label: 'eBay', parser: parseEbay, waitForSelector: 'h1' }),
};
