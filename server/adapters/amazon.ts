import * as cheerio from 'cheerio';
import {
  clean,
  cleanTitle,
  currencyFromPrice,
  extractBalanced,
  mergeProduct,
  normaliseImages,
  parseJsonLd,
  parseMeta,
  runChain,
  toNumber,
} from './common';
import type { Adapter, ProductData } from './types';

/** Parse an Amazon product detail page. */
export function parseAmazon(html: string, pageUrl: string): Partial<ProductData> {
  const $ = cheerio.load(html);
  const images: string[] = [];

  // 1) colorImages.initial[].hiRes / large (current variant gallery, highest res)
  const ci = html.search(/['"]colorImages['"]\s*:\s*\{\s*['"]initial['"]\s*:/);
  if (ci >= 0) {
    const raw = extractBalanced(html, html.indexOf('[', ci));
    if (raw) {
      try {
        const arr = JSON.parse(raw) as Array<{ hiRes?: string | null; large?: string; mainUrl?: string }>;
        for (const it of arr) images.push((it.hiRes || it.large || it.mainUrl) as string);
      } catch {
        for (const m of raw.matchAll(/"(?:hiRes|large)"\s*:\s*"(https?:[^"]+)"/g)) images.push(m[1]);
      }
    }
  }
  // 2) #landingImage data-a-dynamic-image {url: [w,h]} and data-old-hires
  const landing = $('#landingImage, #imgBlkFront, #ebooksImgBlkFront, #main-image').first();
  const oldHires = landing.attr('data-old-hires');
  if (oldHires) images.push(oldHires);
  const dyn = landing.attr('data-a-dynamic-image');
  if (dyn) {
    try {
      const obj = JSON.parse(dyn) as Record<string, [number, number]>;
      const sorted = Object.entries(obj).sort((a, b) => b[1][0] * b[1][1] - a[1][0] * a[1][1]);
      if (sorted[0]) images.push(sorted[0][0]);
    } catch {
      /* ignore */
    }
  }
  // 3) any other hiRes in scripts (ImageBlockATF)
  if (images.length < 2) {
    for (const m of html.matchAll(/"hiRes"\s*:\s*"(https?:[^"]+)"/g)) images.push(m[1]);
  }
  // 4) thumbnails strip
  $('#altImages img, #imageBlock img').each((_, el) => {
    const src = $(el).attr('src');
    if (src && /\/images\/I\//.test(src)) images.push(src);
  });

  const title = clean($('#productTitle').text()) || clean($('#title').text());
  let brand = clean($('#bylineInfo').text())
    .replace(/^(Visit the|Brand:|Marca:|Marke:)\s*/i, '')
    .replace(/\s*Store$/i, '');
  if (!brand) brand = clean($('tr.po-brand td').last().text());
  const price =
    clean($('#corePrice_feature_div .a-offscreen').first().text()) ||
    clean($('#corePriceDisplay_desktop_feature_div .a-offscreen').first().text()) ||
    clean($('.a-price .a-offscreen').first().text()) ||
    clean($('#priceblock_ourprice, #priceblock_dealprice').first().text());
  const ratingText = $('#acrPopover').attr('title') || $('#acrPopover .a-icon-alt').first().text() || $('i.a-icon-star span').first().text();
  const rating = toNumber((ratingText || '').match(/[\d.,]+/)?.[0]?.replace(',', '.'));

  const variants: string[] = [];
  $('#variation_color_name li, #variation_style_name li, #variation_size_name li, [id^="inline-twister-row"] li').each((_, el) => {
    const t = $(el).attr('title') || $(el).find('img').attr('alt') || $(el).text();
    const v = clean(t).replace(/^Click to select\s*/i, '');
    if (v) variants.push(v);
  });
  const sel = clean($('#variation_color_name .selection, #variation_style_name .selection').text());
  if (sel) variants.unshift(sel);
  const dvd = html.match(/"dimensionValuesDisplayData"\s*:\s*(\{[^}]*\})/);
  if (dvd) {
    try {
      const o = JSON.parse(dvd[1]) as Record<string, string[]>;
      for (const arr of Object.values(o)) variants.push(...arr.map(String));
    } catch {
      /* ignore */
    }
  }
  const bullets = $('#feature-bullets li')
    .map((_, el) => clean($(el).text()))
    .get()
    .filter(Boolean)
    .join(' • ');

  const meta = parseMeta($);
  const ld = parseJsonLd($);
  const merged = mergeProduct(
    { title, brand: brand || undefined, price: price || undefined, rating, images, variants, description: bullets || undefined },
    ld,
    { title: cleanTitle(meta.title), images: meta.images },
  );
  merged.images = normaliseImages(merged.images ?? [], pageUrl);
  merged.currency = merged.currency ?? currencyFromPrice(merged.price);
  return merged;
}

export const amazonAdapter: Adapter = {
  marketplace: 'amazon',
  scrape: (p, ctx) =>
    runChain(p, ctx, {
      parser: parseAmazon,
      label: `Amazon${p.region ? ` (${p.region.toUpperCase()})` : ''}`,
      waitForSelector: '#productTitle',
    }),
};
