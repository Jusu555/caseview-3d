import { describe, expect, it } from 'vitest';
import { parseProductUrl, slugToTitle } from '../../server/lib/url';
import { resolveProductUrl } from '../../server/lib/resolve';
import { ScanFailure } from '../../server/lib/errors';
import { detectMarketplace } from '../../src/api/client';
import { mockNet } from './helpers';

describe('parseProductUrl', () => {
  it('extracts Amazon ASIN and canonicalises, stripping tracking', () => {
    const p = parseProductUrl(
      'https://www.amazon.com/Crystal-Clear-Case-iPhone-Pro/dp/B0DXYZ1234/ref=sr_1_3?crid=1&keywords=case&tag=aff-20&th=1#reviews',
    );
    expect(p.marketplace).toBe('amazon');
    expect(p.region).toBe('us');
    expect(p.ids.asin).toBe('B0DXYZ1234');
    expect(p.url).toBe('https://www.amazon.com/dp/B0DXYZ1234');
    expect(p.slugTitle).toBe('Crystal Clear Case iPhone Pro');
  });

  it('handles Amazon gp/product, regional TLDs and missing scheme', () => {
    expect(parseProductUrl('amazon.co.uk/gp/product/B0ABCDEF12').ids.asin).toBe('B0ABCDEF12');
    expect(parseProductUrl('amazon.co.uk/gp/product/B0ABCDEF12').region).toBe('uk');
    expect(parseProductUrl('https://www.amazon.sg/dp/b0abcdef12?psc=1').url).toBe('https://www.amazon.sg/dp/B0ABCDEF12');
    expect(parseProductUrl('https://www.amazon.co.jp/gp/aw/d/B0ABCDEF12').region).toBe('jp');
  });

  it('extracts Shopee shop/item ids from slug and /product/ forms', () => {
    const a = parseProductUrl('https://shopee.sg/Clear-Magnetic-Case-iPhone-18-Pro-Max-i.123456789.23456789012?sp_atk=abc&xptdk=def');
    expect(a.marketplace).toBe('shopee');
    expect(a.region).toBe('sg');
    expect(a.ids).toMatchObject({ shopId: '123456789', itemId: '23456789012' });
    expect(a.url).toBe('https://shopee.sg/product/123456789/23456789012');
    expect(a.slugTitle).toBe('Clear Magnetic Case iPhone 18 Pro Max');
    const b = parseProductUrl('https://shopee.ph/product/111/222');
    expect(b.region).toBe('ph');
    expect(b.ids).toMatchObject({ shopId: '111', itemId: '222' });
    expect(parseProductUrl('https://shopee.co.id/Casing-Bening-i.1.2').region).toBe('id');
    expect(parseProductUrl('https://shopee.co.th/x-i.1.2').region).toBe('th');
    expect(parseProductUrl('https://shopee.vn/%E1%BB%90p-l%C6%B0ng-i.5.6').slugTitle).toBe('Ốp lưng');
  });

  it('extracts Lazada item and sku ids', () => {
    const p = parseProductUrl('https://www.lazada.com.ph/products/clear-case-iphone-18-pro-i4123456789-s21234567890.html?spm=a2o4l.pdp&clickTrackInfo=x');
    expect(p.marketplace).toBe('lazada');
    expect(p.region).toBe('ph');
    expect(p.ids).toMatchObject({ itemId: '4123456789', skuId: '21234567890' });
    expect(p.url).toBe('https://www.lazada.com.ph/products/clear-case-iphone-18-pro-i4123456789-s21234567890.html');
    expect(p.slugTitle).toBe('clear case iphone 18 pro');
    expect(parseProductUrl('https://www.lazada.sg/products/i3000000001.html').ids.itemId).toBe('3000000001');
    expect(parseProductUrl('https://www.lazada.co.th/products/x-i1-s2.html').region).toBe('th');
  });

  it('extracts AliExpress item ids across domains', () => {
    const p = parseProductUrl('https://www.aliexpress.us/item/1005006123456789.html?spm=a2g0o&gatewayAdapt=glo2usa');
    expect(p.marketplace).toBe('aliexpress');
    expect(p.ids.itemId).toBe('1005006123456789');
    expect(p.url).toBe('https://www.aliexpress.us/item/1005006123456789.html');
    expect(parseProductUrl('https://m.aliexpress.com/item/1005001.html').url).toBe('https://www.aliexpress.com/item/1005001.html');
    expect(parseProductUrl('https://vi.aliexpress.com/item/1005009999999999.html').url).toBe('https://www.aliexpress.com/item/1005009999999999.html');
  });

  it('extracts Temu, Tokopedia, eBay, Walmart and Etsy ids', () => {
    const t = parseProductUrl('https://www.temu.com/clear-case-for-iphone-18-pro-g-601099512345678.html?_x_ads=1&refer_page_name=home');
    expect(t.ids.goodsId).toBe('601099512345678');
    expect(t.url).toBe('https://www.temu.com/clear-case-for-iphone-18-pro-g-601099512345678.html');
    const tk = parseProductUrl('https://www.tokopedia.com/casestore/casing-bening-iphone-18-pro-magsafe?extParam=ivf%3Dfalse');
    expect(tk.ids).toMatchObject({ shopSlug: 'casestore', productSlug: 'casing-bening-iphone-18-pro-magsafe' });
    expect(tk.url).toBe('https://www.tokopedia.com/casestore/casing-bening-iphone-18-pro-magsafe');
    const e = parseProductUrl('https://www.ebay.com/itm/Rugged-Case-iPhone-18/256123456789?hash=item3b&_trksid=p123');
    expect(e.ids.itemId).toBe('256123456789');
    expect(e.url).toBe('https://www.ebay.com/itm/256123456789');
    const w = parseProductUrl('https://www.walmart.com/ip/Silicone-Case-iPhone-18/5123456789?athbdg=L1600');
    expect(w.ids.itemId).toBe('5123456789');
    expect(w.url).toBe('https://www.walmart.com/ip/Silicone-Case-iPhone-18/5123456789');
    const et = parseProductUrl('https://www.etsy.com/listing/1234567890/pressed-flower-case?ga_order=most_relevant&ref=sr_gallery-1-3');
    expect(et.ids.listingId).toBe('1234567890');
    expect(et.url).toBe('https://www.etsy.com/listing/1234567890/pressed-flower-case');
  });

  it('normalises generic shop URLs and extracts the URL from share text', () => {
    const g = parseProductUrl('Look at this! https://shop.example.com/products/glitter-case-air-2?utm_source=ig&variant=42&fbclid=zz');
    expect(g.marketplace).toBe('generic');
    expect(g.url).toBe('https://shop.example.com/products/glitter-case-air-2?variant=42');
    expect(g.slugTitle).toBe('glitter case air 2');
  });

  it('flags short links', () => {
    for (const u of ['https://a.co/d/abc123', 'https://amzn.to/3xYz', 'https://amzn.asia/d/abc', 'https://s.shopee.sg/AbC', 'https://shp.ee/xyz', 'https://s.lazada.sg/s.abc', 'https://c.lazada.com.ph/t/c.xyz', 'https://bit.ly/3abc', 'https://a.aliexpress.com/_mK1', 'https://temu.to/m/abc']) {
      expect(parseProductUrl(u).isShortLink, u).toBe(true);
    }
  });

  it('rejects junk', () => {
    expect(() => parseProductUrl('')).toThrow(ScanFailure);
    expect(() => parseProductUrl('not a url')).toThrow(ScanFailure);
    expect(() => parseProductUrl('ftp://example.com/x')).toThrow(ScanFailure);
    expect(() => parseProductUrl('javascript:alert(1)')).toThrow(ScanFailure);
  });

  it('slugToTitle', () => {
    expect(slugToTitle('Clear-Case_for+iPhone')).toBe('Clear Case for iPhone');
    expect(slugToTitle('123')).toBeUndefined();
  });
});

describe('detectMarketplace (client)', () => {
  it('detects by hostname', () => {
    expect(detectMarketplace('https://www.amazon.de/dp/B0ABCDEF12')).toBe('amazon');
    expect(detectMarketplace('shopee.ph/abc-i.1.2')).toBe('shopee');
    expect(detectMarketplace('https://s.lazada.sg/s.x')).toBe('lazada');
    expect(detectMarketplace('https://www.tokopedia.com/a/b')).toBe('tokopedia');
    expect(detectMarketplace('https://www.etsy.com/listing/1')).toBe('etsy');
    expect(detectMarketplace('https://www.walmart.com/ip/1')).toBe('walmart');
    expect(detectMarketplace('https://www.ebay.co.uk/itm/1')).toBe('ebay');
    expect(detectMarketplace('https://www.temu.com/x-g-1.html')).toBe('temu');
    expect(detectMarketplace('https://best.aliexpress.com/')).toBe('aliexpress');
    expect(detectMarketplace('https://myshop.example/products/x')).toBe('generic');
    expect(detectMarketplace('hello world')).toBeNull();
    expect(detectMarketplace('')).toBeNull();
  });
});

describe('resolveProductUrl (short links, mocked network)', () => {
  it('follows amzn.to -> amazon.com redirects', async () => {
    const { net, calls } = mockNet({
      'https://amzn.to/3xYz': { status: 301, headers: { location: 'https://www.amazon.com/dp/B0DXYZ1234?tag=x&linkCode=y' } },
    });
    const r = await resolveProductUrl('https://amzn.to/3xYz', net);
    expect(r.parsed.marketplace).toBe('amazon');
    expect(r.parsed.ids.asin).toBe('B0DXYZ1234');
    expect(r.hops).toBe(1);
    expect(calls).toEqual(['https://amzn.to/3xYz']);
  });

  it('follows a.co multi-hop redirects', async () => {
    const { net } = mockNet({
      'https://a.co/d/abc123': { status: 302, headers: { location: 'https://www.amazon.com/gp/redirect?x=1' } },
      'https://www.amazon.com/gp/redirect?x=1': { status: 301, headers: { location: '/dp/B0AAAABBBB/ref=x' } },
    });
    const r = await resolveProductUrl('https://a.co/d/abc123', net);
    expect(r.parsed.ids.asin).toBe('B0AAAABBBB');
    expect(r.hops).toBe(2);
  });

  it('expands s.shopee.* to a regional item URL', async () => {
    const { net } = mockNet({
      'https://s.shopee.sg/AbC': { status: 302, headers: { location: 'https://shopee.sg/universal-link/product/123/456?smtt=0.0.9&utm_source=x' } },
    });
    const r = await resolveProductUrl('https://s.shopee.sg/AbC', net);
    expect(r.parsed.marketplace).toBe('shopee');
    expect(r.parsed.ids).toMatchObject({ shopId: '123', itemId: '456' });
    expect(r.parsed.url).toBe('https://shopee.sg/product/123/456');
  });

  it('expands Lazada JS-redirect share pages', async () => {
    const { net } = mockNet({
      'https://c.lazada.com.ph/t/c.xyz': {
        status: 200,
        body: `<html><script>window.location.href = "https://www.lazada.com.ph/products/case-i111-s222.html?trafficFrom=share";</script></html>`,
      },
    });
    const r = await resolveProductUrl('https://c.lazada.com.ph/t/c.xyz', net);
    expect(r.parsed.marketplace).toBe('lazada');
    expect(r.parsed.ids.itemId).toBe('111');
  });

  it('expands bit.ly to any marketplace', async () => {
    const { net } = mockNet({
      'https://bit.ly/3abc': { status: 301, headers: { location: 'https://www.etsy.com/listing/987654321/x' } },
    });
    const r = await resolveProductUrl('https://bit.ly/3abc', net);
    expect(r.parsed.marketplace).toBe('etsy');
  });

  it('re-checks SSRF on every hop', async () => {
    const { net } = mockNet({
      'https://bit.ly/evil': { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } },
    });
    await expect(resolveProductUrl('https://bit.ly/evil', net)).rejects.toMatchObject({ code: 'invalid_url' });
  });

  it('rejects hosts resolving to private IPs mid-chain', async () => {
    const { net } = mockNet(
      { 'https://bit.ly/x': { status: 302, headers: { location: 'https://internal.example.com/p' } } },
      { lookup: async (h) => (h === 'internal.example.com' ? ['10.0.0.5'] : ['93.184.216.34']) },
    );
    await expect(resolveProductUrl('https://bit.ly/x', net)).rejects.toMatchObject({ code: 'invalid_url' });
  });

  it('stops after 5 hops', async () => {
    const routes: Record<string, { status: number; headers: Record<string, string> }> = {};
    for (let i = 0; i < 8; i++) routes[`https://bit.ly/l${i}`] = { status: 302, headers: { location: `https://bit.ly/l${i + 1}` } };
    const { net } = mockNet(routes);
    await expect(resolveProductUrl('https://bit.ly/l0', net)).rejects.toBeInstanceOf(ScanFailure);
  });

  it('passes through non-short links without network', async () => {
    const { net, calls } = mockNet({});
    const r = await resolveProductUrl('https://www.amazon.com/dp/B0DXYZ1234', net);
    expect(r.hops).toBe(0);
    expect(calls).toHaveLength(0);
  });
});
