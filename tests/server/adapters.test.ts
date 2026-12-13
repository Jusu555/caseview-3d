import { describe, expect, it } from 'vitest';
import { parseAmazon, amazonAdapter } from '../../server/adapters/amazon';
import { parseShopeeItemJson, parseShopeeHtml, shopeeAdapter } from '../../server/adapters/shopee';
import { parseLazada } from '../../server/adapters/lazada';
import { parseAliExpress } from '../../server/adapters/aliexpress';
import { parseTemu } from '../../server/adapters/temu';
import { parseTokopedia } from '../../server/adapters/tokopedia';
import { parseEbay } from '../../server/adapters/ebay';
import { parseWalmart } from '../../server/adapters/walmart';
import { parseEtsy } from '../../server/adapters/etsy';
import { genericAdapter } from '../../server/adapters/generic';
import { detectBlock, extractBalanced, genericParse, upgradeImageUrl } from '../../server/adapters/common';
import { AdapterError } from '../../server/adapters/types';
import { parseProductUrl } from '../../server/lib/url';
import { fixture, mockNet } from './helpers';

describe('image URL upgrades', () => {
  it('strips size tokens', () => {
    expect(upgradeImageUrl('https://m.media-amazon.com/images/I/71abc+XY._AC_SX679_.jpg')).toBe('https://m.media-amazon.com/images/I/71abc+XY.jpg');
    expect(upgradeImageUrl('//img.lazcdn.com/g/p/abc.jpg_720x720q80.jpg_.webp')).toBe('https://img.lazcdn.com/g/p/abc.jpg');
    expect(upgradeImageUrl('https://ae01.alicdn.com/kf/Sxyz.jpg_220x220.jpg')).toBe('https://ae01.alicdn.com/kf/Sxyz.jpg');
    expect(upgradeImageUrl('https://i.ebayimg.com/images/g/AbC/s-l500.jpg')).toBe('https://i.ebayimg.com/images/g/AbC/s-l1600.jpg');
    expect(upgradeImageUrl('https://i.etsystatic.com/1/r/il/a/1/il_794xN.1_x.jpg')).toBe('https://i.etsystatic.com/1/r/il/a/1/il_fullxfull.1_x.jpg');
    expect(upgradeImageUrl('https://down-sg.img.susercontent.com/file/sg-abc_tn')).toBe('https://down-sg.img.susercontent.com/file/sg-abc');
  });
});

describe('extractBalanced', () => {
  it('handles nested braces inside strings', () => {
    const src = 'var x = {"a":"}{","b":[1,{"c":2}]}; more';
    expect(JSON.parse(extractBalanced(src, 0)!)).toEqual({ a: '}{', b: [1, { c: 2 }] });
  });
});

describe('marketplace parsers (synthetic fixtures)', () => {
  it('Amazon: title, brand, price, rating, hi-res gallery, variants', () => {
    const d = parseAmazon(fixture('amazon.html'), 'https://www.amazon.com/dp/B0DXYZ1234');
    expect(d.title).toBe('Crystal Clear Case for iPhone 18 Pro Max / 18 Pro, Magnetic Shockproof Slim Cover');
    expect(d.brand).toBe('Lumina');
    expect(d.price).toBe('$15.99');
    expect(d.currency).toBe('USD');
    expect(d.rating).toBe(4.6);
    expect(d.images!.slice(0, 3)).toEqual([
      'https://m.media-amazon.com/images/I/71mainBBB.jpg',
      'https://m.media-amazon.com/images/I/81backDDD.jpg',
      'https://m.media-amazon.com/images/I/61sideEEE.jpg',
    ]);
    expect(d.images!.some((u) => /transparent-pixel/.test(u))).toBe(false);
    expect(d.variants).toEqual(expect.arrayContaining(['Clear', 'Black Edge']));
    expect(d.description).toMatch(/MagSafe/);
  });

  it('Amazon captcha page is detected as blocked', () => {
    expect(detectBlock(200, fixture('amazon-captcha.html'))).toBeTruthy();
    expect(detectBlock(200, fixture('amazon.html'))).toBeNull();
    expect(detectBlock(403, '')).toBe('HTTP 403');
  });

  it('Shopee: get_pc JSON -> regional image hosts, scaled price, variants', () => {
    const d = parseShopeeItemJson(JSON.parse(fixture('shopee-pdp.json')), 'sg')!;
    expect(d.title).toMatch(/^Clear Magnetic Case for iPhone 18 Pro Max/);
    expect(d.images![0]).toBe('https://down-sg.img.susercontent.com/file/sg-11134207-7rbk0-m1img00001');
    expect(d.images).toHaveLength(5); // 3 product + 2 variant images
    expect(d.price).toBe('5.99');
    expect(d.currency).toBe('SGD');
    expect(d.rating).toBeCloseTo(4.81);
    expect(d.brand).toBeUndefined(); // "0" placeholder
    expect(d.variants).toEqual(expect.arrayContaining(['iPhone 18 Pro Max', 'Clear']));
  });

  it('Shopee: SEO HTML (JSON-LD + og:image)', () => {
    const d = parseShopeeHtml(fixture('shopee.html'), 'https://shopee.sg/product/1/2', parseProductUrl('https://shopee.sg/product/1/2'));
    expect(d.title).toBe('Clear Case iPhone 18 Pro');
    expect(d.images).toContain('https://down-sg.img.susercontent.com/file/sg-11134207-7rbk0-m1ldimage01');
    expect(d.price).toBe('5.99');
  });

  it('Lazada: __moduleData__ skuGalleries, price, rating, variants', () => {
    const d = parseLazada(fixture('lazada.html'), 'https://www.lazada.com.ph/products/x-i1.html');
    expect(d.title).toBe('Ốp lưng trong suốt iPhone 18 Pro Max chống sốc MagSafe');
    expect(d.images!.slice(0, 3)).toEqual([
      'https://img.lazcdn.com/g/p/aaa111.jpg',
      'https://img.lazcdn.com/g/p/bbb222.png',
      'https://img.lazcdn.com/g/p/ccc333.jpg',
    ]);
    expect(d.images!.some((u) => /video/.test(u))).toBe(false);
    expect(d.price).toBe('₱199.00');
    expect(d.rating).toBe(4.9);
    expect(d.brand).toBeUndefined();
    expect(d.variants).toEqual(['iPhone 18 Pro', 'iPhone 18 Pro Max']);
  });

  it('AliExpress: runParams imagePathList + sku images', () => {
    const d = parseAliExpress(fixture('aliexpress.html'), 'https://www.aliexpress.com/item/1.html');
    expect(d.title).toMatch(/Chrome Edge Clear Case/);
    expect(d.images).toEqual(
      expect.arrayContaining(['https://ae01.alicdn.com/kf/S1111aaaa.jpg', 'https://ae01.alicdn.com/kf/S3333cccc.png', 'https://ae01.alicdn.com/kf/S4444dddd.jpg']),
    );
    expect(d.price).toBe('US $3.49');
    expect(d.rating).toBe(4.8);
    expect(d.variants).toEqual(['Silver', 'Gold']);
  });

  it('Temu: rawData gallery', () => {
    const d = parseTemu(fixture('temu.html'), 'https://www.temu.com/x-g-1.html');
    expect(d.title).toBe('Frosted Matte Translucent Case for iPhone 18e');
    expect(d.images!.slice(0, 2)).toEqual(['https://img.kwcdn.com/product/fancy/aaa-111.jpg', 'https://img.kwcdn.com/product/fancy/bbb-222.jpg']);
  });

  it('Tokopedia: urlMaxRes pictures', () => {
    const d = parseTokopedia(fixture('tokopedia.html'), 'https://www.tokopedia.com/a/b');
    expect(d.images).toContain('https://images.tokopedia.net/img/cache/900/VqbcmM/2026/10/1/pic222.jpg');
    expect(d.title).toMatch(/Casing Kulit iPhone 18 Pro/);
    expect(d.variants).toEqual(['Coklat']);
  });

  it('eBay: carousel zoom images + title + variants', () => {
    const d = parseEbay(fixture('ebay.html'), 'https://www.ebay.com/itm/1');
    expect(d.title).toBe('Rugged Armor Case for iPhone 18 Pro Heavy Duty Kickstand');
    expect(d.images).toEqual(['https://i.ebayimg.com/images/g/AbCdEfGh/s-l1600.jpg', 'https://i.ebayimg.com/images/g/ZyXwVuTs/s-l1600.jpg']);
    expect(d.variants).toEqual(['Black', 'Navy Blue']);
  });

  it('Walmart: __NEXT_DATA__ product', () => {
    const d = parseWalmart(fixture('walmart.html'), 'https://www.walmart.com/ip/1');
    expect(d.title).toBe('Liquid Silicone Case for iPhone 18, Lavender');
    expect(d.brand).toBe('Onn');
    expect(d.images).toEqual(['https://i5.walmartimages.com/seo/case-1.jpeg', 'https://i5.walmartimages.com/asr/case-2.jpeg']);
    expect(d.price).toBe('$9.97');
    expect(d.variants).toEqual(['Lavender', 'Midnight']);
  });

  it('Etsy: JSON-LD ImageObjects upgraded to fullxfull', () => {
    const d = parseEtsy(fixture('etsy.html'), 'https://www.etsy.com/listing/1');
    expect(d.title).toBe('Pressed Flower Clear Phone Case iPhone 18 Pro Max');
    expect(d.brand).toBe('PetalStudio');
    expect(d.images![0]).toBe('https://i.etsystatic.com/12345/r/il/abcdef/111111/il_fullxfull.111111_aaaa.jpg');
    expect(d.price).toBe('24.00');
    expect(d.variants).toEqual(['iPhone 18 Pro', 'iPhone 18 Pro Max']);
  });

  it('Generic: og + JSON-LD + largest <img>, logos excluded, relative URLs resolved', () => {
    const d = genericParse(fixture('generic.html'), 'https://tiny.example/products/glitter');
    expect(d.title).toBe('Holographic Glitter Case for iPhone Air 2');
    expect(d.images).toEqual(
      expect.arrayContaining(['https://tiny.example/images/glitter-main.jpg', 'https://tiny.example/images/glitter-back.jpg', 'https://tiny.example/images/glitter-side-1200.jpg']),
    );
    expect(d.images!.some((u) => /logo/.test(u))).toBe(false);
    expect(d.currency).toBe('EUR');
  });
});

describe('adapter strategy chain (mocked network)', () => {
  it('Amazon direct fetch succeeds', async () => {
    const p = parseProductUrl('https://www.amazon.com/dp/B0DXYZ1234');
    const { net } = mockNet({ 'https://www.amazon.com/dp/B0DXYZ1234': { body: fixture('amazon.html') } });
    const r = await amazonAdapter.scrape(p, { net });
    expect(r.via).toBe('direct');
    expect(r.images.length).toBeGreaterThanOrEqual(3);
  });

  it('Amazon captcha -> blocked AdapterError with slug-title partial data', async () => {
    const p = parseProductUrl('https://www.amazon.com/Crystal-Clear-Case-iPhone-18-Pro/dp/B0DXYZ1234');
    const { net } = mockNet({ 'https://www.amazon.com/dp/B0DXYZ1234': { status: 503, body: fixture('amazon-captcha.html') } });
    const err = await amazonAdapter.scrape(p, { net }).catch((e) => e);
    expect(err).toBeInstanceOf(AdapterError);
    expect(err.code).toBe('blocked');
    expect(err.partial.title).toBe('Crystal Clear Case iPhone 18 Pro');
    expect(err.partial.images).toEqual([]);
  });

  it('falls back to the headless browser when blocked', async () => {
    const p = parseProductUrl('https://www.amazon.com/dp/B0DXYZ1234');
    const { net } = mockNet({ 'https://www.amazon.com/dp/B0DXYZ1234': { status: 403, body: 'denied' } });
    const r = await amazonAdapter.scrape(p, {
      net,
      renderPage: async (url) => ({ html: fixture('amazon.html'), url, json: [] }),
    });
    expect(r.via).toBe('playwright');
    expect(r.title).toMatch(/Crystal Clear Case/);
  });

  it('Shopee uses the JSON API first', async () => {
    const p = parseProductUrl('https://shopee.sg/x-i.123456789.23456789012');
    const { net, calls } = mockNet({
      'https://shopee.sg/api/v4/pdp/get_pc*': { body: fixture('shopee-pdp.json'), headers: { 'content-type': 'application/json' } },
    });
    const r = await shopeeAdapter.scrape(p, { net });
    expect(r.via).toBe('api');
    expect(r.images[0]).toMatch(/^https:\/\/down-sg\.img\.susercontent\.com\/file\//);
    expect(calls[0]).toContain('item_id=23456789012&shop_id=123456789');
  });

  it('Shopee anti-bot error -> HTML -> captured JSON in headless browser', async () => {
    const p = parseProductUrl('https://shopee.ph/x-i.1.2');
    const { net } = mockNet({
      'https://shopee.ph/api/v4/*': { status: 418, body: fixture('shopee-blocked.json'), headers: { 'content-type': 'application/json' } },
      'https://shopee.ph/product/1/2': { body: '<html><body><div id="main"></div></body></html>' },
    });
    const r = await shopeeAdapter.scrape(p, {
      net,
      renderPage: async (url) => ({ html: '<html></html>', url, json: [{ url: 'https://shopee.ph/api/v4/pdp/get_pc?x', body: JSON.parse(fixture('shopee-pdp.json')) }] }),
    });
    expect(r.via).toBe('playwright');
    expect(r.images[0]).toMatch(/^https:\/\/down-ph\.img\.susercontent\.com\/file\//);
  });

  it('Generic: Shopify .js product endpoint', async () => {
    const p = parseProductUrl('https://tiny.example/products/glitter-case');
    const { net } = mockNet({
      'https://tiny.example/products/glitter-case.js': {
        body: JSON.stringify({ title: 'Glitter Case', vendor: 'Tiny', price: 1900, images: ['//cdn.shopify.com/s/files/1/a_800x.jpg'], variants: [{ title: 'iPhone 18 Pro' }] }),
        headers: { 'content-type': 'application/json' },
      },
    });
    const r = await genericAdapter.scrape(p, { net });
    expect(r.via).toBe('api');
    expect(r.images).toEqual(['https://cdn.shopify.com/s/files/1/a.jpg']);
    expect(r.price).toBe('19.00');
  });

  it('404 -> not_found', async () => {
    const p = parseProductUrl('https://www.etsy.com/listing/1234567');
    const { net } = mockNet({ 'https://www.etsy.com/listing/1234567': { status: 404, body: 'gone' } });
    const err = await (await import('../../server/adapters/etsy')).etsyAdapter.scrape(p, { net }).catch((e) => e);
    expect(err.code).toBe('not_found');
  });

  it('never returns site chrome: browser redirected to a login page -> blocked', async () => {
    const p = parseProductUrl('https://www.temu.com/clear-case-g-601099650000000.html');
    const { net } = mockNet({ 'https://www.temu.com/clear-case-g-601099650000000.html': { status: 403, body: 'denied' } });
    const err = await (await import('../../server/adapters/temu')).temuAdapter
      .scrape(p, {
        net,
        renderPage: async () => ({
          html: '<html><head><title>Temu | Login</title><meta property="og:image" content="https://img.kwcdn.com/product/logo-banner.jpg"></head></html>',
          url: 'https://www.temu.com/login.html?from=goods',
          json: [],
        }),
      })
      .catch((e) => e);
    expect(err).toBeInstanceOf(AdapterError);
    expect(err.code).toBe('blocked');
    expect(err.partial.title).toBe('clear case'); // slug title, not "Temu | Login"
    expect(err.partial.images).toEqual([]);
  });

  it('drops boilerplate titles from partial data', async () => {
    const p = parseProductUrl('https://shopee.sg/Clear-Case-iPhone-18-i.1.2');
    const { net } = mockNet({
      'https://shopee.sg/api/v4/*': { status: 403, body: '{}', headers: { 'content-type': 'application/json' } },
      'https://shopee.sg/product/1/2': { body: '<html><head><title>Shopee Singapore | Cheaper, Faster On Shopee</title></head></html>' },
    });
    const err = await shopeeAdapter.scrape(p, { net }).catch((e) => e);
    expect(err.code).toBe('blocked');
    expect(err.partial.title).toBe('Clear Case iPhone 18');
  });
});
