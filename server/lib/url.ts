/**
 * Product URL validation, normalisation and ID extraction for all marketplaces.
 */
import type { Marketplace } from '../../src/shared/types';
import { detectMarketplaceInfo } from '../../src/api/marketplace';
import { ScanFailure } from './errors';

export interface ProductIds {
  asin?: string;
  shopId?: string;
  itemId?: string;
  skuId?: string;
  goodsId?: string;
  listingId?: string;
  shopSlug?: string;
  productSlug?: string;
}

export interface ParsedProductUrl {
  /** Canonical URL (tracking stripped, canonical path where known). Used as cache key and fetch target. */
  url: string;
  host: string;
  marketplace: Marketplace;
  region?: string;
  isShortLink: boolean;
  ids: ProductIds;
  /** Human-readable title guessed from the URL slug (partial data when blocked). */
  slugTitle?: string;
}

const TRACKING_PARAMS =
  /^(utm_.*|fbclid|gclid|dclid|msclkid|yclid|igshid|mc_[ce]id|ref|ref_|tag|linkcode|linkid|camp|creative|creativeasin|ascsubtag|psc|pd_rd_.*|pf_rd_.*|content-id|sp_csd|spm|scm|smtt|sp_atk|xptdk|uls_trackid|share_id|publish_id|sub_id|af_.*|aff_.*|clickid|click_id|trackingid|mkevt|mkcid|mkrid|campid|toolid|customid|_trkparams|_trksid|from|source|share_from|is_from_webapp|sender_device|_branch_match_id|_branch_referrer|srsltid|epik|ga_.*|_ga|_gl)$/i;

/** Turn a URL slug like "Clear-Case-for-iPhone-18-Pro" into "Clear Case for iPhone 18 Pro". */
export function slugToTitle(slug: string | undefined): string | undefined {
  if (!slug) return undefined;
  let s = slug;
  try {
    s = decodeURIComponent(slug);
  } catch {
    /* keep raw */
  }
  s = s.replace(/\.html?$/i, '').replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length < 4 || /^\d+$/.test(s)) return undefined;
  return s.length > 200 ? s.slice(0, 200) : s;
}

function cleanQuery(u: URL, keep?: string[]): void {
  const entries = [...u.searchParams.entries()].filter(([k]) =>
    keep ? keep.includes(k) : !TRACKING_PARAMS.test(k),
  );
  entries.sort(([a], [b]) => a.localeCompare(b));
  u.search = '';
  for (const [k, v] of entries) u.searchParams.append(k, v);
}

export function coerceUrl(input: string): URL {
  const raw = (input ?? '').trim();
  if (!raw) throw new ScanFailure('invalid_url', 'Please paste a product link.');
  if (raw.length > 4096) throw new ScanFailure('invalid_url', 'That link is too long.');
  // Users often paste "Check this out! https://..." from share sheets.
  const embedded = raw.match(/https?:\/\/[^\s<>"']+/i);
  const candidate = embedded ? embedded[0] : raw;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    throw new ScanFailure('invalid_url', 'That does not look like a valid link.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new ScanFailure('invalid_url', 'Only http(s) product links are supported.');
  }
  if (!u.hostname.includes('.')) throw new ScanFailure('invalid_url', 'That does not look like a valid link.');
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  if (u.protocol === 'http:') u.protocol = 'https:';
  return u;
}

/** Parse, validate and normalise a product URL. Does not hit the network. */
export function parseProductUrl(input: string): ParsedProductUrl {
  const u = coerceUrl(input);
  const info = detectMarketplaceInfo(u.toString());
  if (!info) throw new ScanFailure('invalid_url', 'That does not look like a valid link.');
  const { marketplace, region, isShortLink } = info;
  const ids: ProductIds = {};
  let slugTitle: string | undefined;
  const path = u.pathname;
  let canonical: URL = new URL(u.toString());

  if (isShortLink) {
    return { url: u.toString(), host: u.hostname, marketplace, region, isShortLink, ids };
  }

  switch (marketplace) {
    case 'amazon': {
      const m =
        path.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/(?:tg\/detail\/-|ASIN)|o|product|d)\/([A-Z0-9]{10})(?=[/?]|$)/i) ??
        (u.searchParams.get('asin') ? [, u.searchParams.get('asin')!] : null);
      if (m) {
        ids.asin = m[1]!.toUpperCase();
        const slug = path.match(/^\/([^/]+)\/(?:dp|gp)\//)?.[1];
        slugTitle = slugToTitle(slug);
        canonical = new URL(`https://${u.hostname.startsWith('www.') ? u.hostname : 'www.' + u.hostname.replace(/^m\./, '')}/dp/${ids.asin}`);
      } else cleanQuery(canonical);
      break;
    }
    case 'shopee': {
      const m1 = path.match(/^\/(.*)-i\.(\d+)\.(\d+)/);
      const m2 = path.match(/\/product\/(\d+)\/(\d+)/);
      const m3 = path.match(/^\/[^/]+\/(\d+)\/(\d+)\/?$/); // /shop-name/123/456 (share links)
      if (m1) {
        ids.shopId = m1[2];
        ids.itemId = m1[3];
        slugTitle = slugToTitle(m1[1].split('/').pop());
      } else if (m2) {
        ids.shopId = m2[1];
        ids.itemId = m2[2];
      } else if (m3) {
        ids.shopId = m3[1];
        ids.itemId = m3[2];
      }
      if (ids.shopId && ids.itemId) {
        canonical = new URL(`https://${u.hostname}/product/${ids.shopId}/${ids.itemId}`);
      } else cleanQuery(canonical);
      break;
    }
    case 'lazada': {
      const m = path.match(/\/products\/(?:(.*?)-)?i(\d+)(?:-s(\d+))?(?:\.html)?/);
      if (m) {
        ids.itemId = m[2];
        if (m[3]) ids.skuId = m[3];
        slugTitle = slugToTitle(m[1]);
        cleanQuery(canonical, []);
      } else cleanQuery(canonical);
      break;
    }
    case 'aliexpress': {
      const m = path.match(/\/(?:item|i)\/(?:[^/]+\/)?(\d{6,20})\.html/) ?? path.match(/\/store\/product\/[^/]+\/\d+_(\d+)\.html/);
      const q = u.searchParams.get('productId');
      const id = m?.[1] ?? (q && /^\d+$/.test(q) ? q : undefined);
      if (id) {
        ids.itemId = id;
        const host = u.hostname.replace(/^(m|[a-z]{2})\.aliexpress\./, 'www.aliexpress.');
        canonical = new URL(`https://${host}/item/${id}.html`);
      } else cleanQuery(canonical);
      break;
    }
    case 'temu': {
      const m = path.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(.*?)-g-(\d+)\.html/);
      const q = u.searchParams.get('goods_id');
      if (m) {
        ids.goodsId = m[2];
        slugTitle = slugToTitle(m[1]);
        cleanQuery(canonical, []);
      } else if (q) {
        ids.goodsId = q;
        cleanQuery(canonical, ['goods_id']);
      } else cleanQuery(canonical);
      break;
    }
    case 'tokopedia': {
      const reserved = /^(search|discovery|p|find|promo|help|about|cart|login|register|top-up|official-store|hot)$/;
      const m = path.match(/^\/([^/]+)\/([^/?]+)\/?$/);
      if (m && !reserved.test(m[1])) {
        ids.shopSlug = m[1];
        ids.productSlug = m[2];
        slugTitle = slugToTitle(m[2]);
        cleanQuery(canonical, []);
      } else cleanQuery(canonical);
      break;
    }
    case 'ebay': {
      const m = path.match(/\/itm\/(?:([^/]+)\/)?(\d{9,15})/);
      if (m) {
        ids.itemId = m[2];
        slugTitle = slugToTitle(m[1]);
        canonical = new URL(`https://${u.hostname.startsWith('www.') ? u.hostname : 'www.' + u.hostname.replace(/^m\./, '')}/itm/${ids.itemId}`);
      } else cleanQuery(canonical);
      break;
    }
    case 'walmart': {
      const m = path.match(/\/ip\/(?:([^/]+)\/)?(\d{5,15})/);
      if (m) {
        ids.itemId = m[2];
        slugTitle = slugToTitle(m[1]);
        cleanQuery(canonical, []);
      } else cleanQuery(canonical);
      break;
    }
    case 'etsy': {
      const m = path.match(/\/listing\/(\d{5,15})(?:\/([^/?]+))?/);
      if (m) {
        ids.listingId = m[1];
        slugTitle = slugToTitle(m[2]);
        canonical = new URL(`https://www.etsy.com/listing/${ids.listingId}${m[2] ? '/' + m[2] : ''}`);
      } else cleanQuery(canonical);
      break;
    }
    default: {
      cleanQuery(canonical);
      const segs = path.split('/').filter(Boolean);
      const best = segs.reduce((a, s) => (s.replace(/[^-_a-z]/gi, '').length > a.replace(/[^-_a-z]/gi, '').length ? s : a), '');
      if (/[-_]/.test(best)) slugTitle = slugToTitle(best);
    }
  }

  return {
    url: canonical.toString(),
    host: canonical.hostname,
    marketplace,
    region,
    isShortLink,
    ids,
    slugTitle,
  };
}

/** Image hosts per Shopee region. */
export function shopeeImageHost(region?: string): string {
  const r = region && /^(sg|ph|my|th|vn|id|tw|br|mx|co|cl)$/.test(region) ? region : 'sg';
  return `https://down-${r}.img.susercontent.com/file/`;
}
