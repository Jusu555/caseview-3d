import type { Marketplace } from '../shared/types';
import { detectMarketplace } from '../api/client';

export interface MarketplaceMeta {
  id: Marketplace;
  name: string;
  /** Short text monogram — we deliberately do not reproduce store logos. */
  mono: string;
  /** Neutral-ish tint for the monogram tile. */
  tint: string;
  regions: string;
  example: string;
}

export const MARKETPLACES: MarketplaceMeta[] = [
  { id: 'amazon', name: 'Amazon', mono: 'Az', tint: '#d9822b', regions: 'Global', example: 'https://www.amazon.com/dp/B0EXAMPLE1' },
  { id: 'shopee', name: 'Shopee', mono: 'Sp', tint: '#e2553a', regions: 'SEA · Taiwan · Brazil', example: 'https://shopee.sg/product/123456/7890123' },
  { id: 'lazada', name: 'Lazada', mono: 'Lz', tint: '#3c4bd6', regions: 'Southeast Asia', example: 'https://www.lazada.com.my/products/i123456-s789.html' },
  { id: 'aliexpress', name: 'AliExpress', mono: 'Ae', tint: '#d6453d', regions: 'Global', example: 'https://www.aliexpress.com/item/1005001234567890.html' },
  { id: 'temu', name: 'Temu', mono: 'Tm', tint: '#e46f1f', regions: 'Global', example: 'https://www.temu.com/goods.html?goods_id=601099' },
  { id: 'tokopedia', name: 'Tokopedia', mono: 'Tk', tint: '#2f9e55', regions: 'Indonesia', example: 'https://www.tokopedia.com/store/case-iphone-18' },
  { id: 'ebay', name: 'eBay', mono: 'eB', tint: '#3a6fd8', regions: 'Global', example: 'https://www.ebay.com/itm/256123456789' },
  { id: 'walmart', name: 'Walmart', mono: 'Wm', tint: '#2a6ac9', regions: 'US · Canada · Mexico', example: 'https://www.walmart.com/ip/123456789' },
  { id: 'etsy', name: 'Etsy', mono: 'Et', tint: '#d0632b', regions: 'Global · handmade', example: 'https://www.etsy.com/listing/1234567890/leather-case' },
];

export const GENERIC_META: MarketplaceMeta = {
  id: 'generic',
  name: 'Other store',
  mono: '··',
  tint: '#7a7f8a',
  regions: 'Any product page',
  example: '',
};

export const UPLOAD_META: MarketplaceMeta = {
  id: 'upload',
  name: 'Photo upload',
  mono: '↑',
  tint: '#6b6f7a',
  regions: 'Any photo',
  example: '',
};

export function marketplaceMeta(id: Marketplace | null | undefined): MarketplaceMeta {
  if (id === 'upload') return UPLOAD_META;
  return MARKETPLACES.find((m) => m.id === id) ?? GENERIC_META;
}

const HOST_HINTS: [RegExp, Marketplace][] = [
  [/(^|\.)amazon\.|(^|\.)amzn\.(to|asia|eu)$|^a\.co$/, 'amazon'],
  [/(^|\.)shopee\.|(^|\.)shp\.ee$/, 'shopee'],
  [/(^|\.)lazada\.|(^|\.)lzd\.co$/, 'lazada'],
  [/(^|\.)aliexpress\.|(^|\.)a\.aliexpress\.com$/, 'aliexpress'],
  [/(^|\.)temu\.com$/, 'temu'],
  [/(^|\.)tokopedia\.(com|link)$|(^|\.)tokopedia\.link$/, 'tokopedia'],
  [/(^|\.)ebay\.|(^|\.)ebay\.us$/, 'ebay'],
  [/(^|\.)walmart\.(com|ca)$|(^|\.)walmart\.com\.mx$/, 'walmart'],
  [/(^|\.)etsy\.(com|me)$/, 'etsy'],
];

export function looksLikeUrl(raw: string): boolean {
  const v = raw.trim();
  if (!v) return false;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return /\./.test(u.hostname) && !/\s/.test(v);
  } catch {
    return false;
  }
}

/** Normalise "amazon.com/dp/…" to "https://amazon.com/dp/…". */
export function normaliseUrl(raw: string): string {
  const v = raw.trim();
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

/**
 * Detect the marketplace for live UI feedback. Prefers the API client's
 * implementation; falls back to a light host match while that is a stub.
 */
export function detectStore(raw: string): Marketplace | null {
  if (!looksLikeUrl(raw)) return null;
  const url = normaliseUrl(raw);
  try {
    const fromApi = detectMarketplace(url);
    if (fromApi) return fromApi;
  } catch {
    /* fall through */
  }
  try {
    const host = new URL(url).hostname.toLowerCase();
    for (const [re, id] of HOST_HINTS) if (re.test(host)) return id;
    return 'generic';
  } catch {
    return null;
  }
}
