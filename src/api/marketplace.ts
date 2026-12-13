/**
 * Pure, dependency-free marketplace detection shared by the browser client
 * (instant UI feedback) and the Node scanner (server/lib/url.ts).
 */
import type { Marketplace } from '../shared/types';

export interface MarketplaceInfo {
  marketplace: Marketplace;
  /** ISO-ish region code derived from the TLD (sg, ph, my, th, vn, id, tw, us, uk, de, ...). */
  region?: string;
  /** True for shortener / share links that must be expanded before scraping. */
  isShortLink: boolean;
}

export const MARKETPLACE_LABELS: Record<Marketplace, string> = {
  amazon: 'Amazon',
  shopee: 'Shopee',
  lazada: 'Lazada',
  aliexpress: 'AliExpress',
  temu: 'Temu',
  tokopedia: 'Tokopedia',
  ebay: 'eBay',
  walmart: 'Walmart',
  etsy: 'Etsy',
  upload: 'Upload',
  generic: 'Online shop',
};

/** Hosts that are pure link shorteners (marketplace unknown until expanded). */
const GENERIC_SHORTENERS = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|rb\.gy|cutt\.ly|shorturl\.at|t\.ly)$/;

const AMAZON_TLD_REGION: Record<string, string> = {
  com: 'us', ca: 'ca', 'com.mx': 'mx', 'com.br': 'br', 'co.uk': 'uk', de: 'de', fr: 'fr', it: 'it',
  es: 'es', nl: 'nl', se: 'se', pl: 'pl', 'com.be': 'be', 'com.tr': 'tr', ae: 'ae', sa: 'sa', eg: 'eg',
  in: 'in', sg: 'sg', 'co.jp': 'jp', 'com.au': 'au', cn: 'cn',
};

const SEA_TLD_REGION: Record<string, string> = {
  sg: 'sg', ph: 'ph', 'com.ph': 'ph', 'com.my': 'my', my: 'my', 'co.th': 'th', vn: 'vn', 'co.id': 'id',
  tw: 'tw', 'com.br': 'br', 'com.mx': 'mx', 'com.co': 'co', cl: 'cl',
};

function tldAfter(host: string, base: string): string | undefined {
  const i = host.indexOf(base + '.');
  if (i < 0) return undefined;
  return host.slice(i + base.length + 1);
}

/** Detect marketplace by hostname. Returns null for unparseable input. */
export function detectMarketplaceInfo(input: string): MarketplaceInfo | null {
  let host: string;
  try {
    const raw = input.trim();
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (!host.includes('.')) return null;
  } catch {
    return null;
  }

  // --- Amazon -------------------------------------------------------------
  if (/^(a\.co|amzn\.to|amzn\.asia|amzn\.eu|amzn\.com)$/.test(host)) {
    return { marketplace: 'amazon', isShortLink: true };
  }
  const amz = host.match(/(?:^|\.)amazon\.([a-z.]+)$/);
  if (amz) return { marketplace: 'amazon', region: AMAZON_TLD_REGION[amz[1]] ?? amz[1], isShortLink: false };

  // --- Shopee -------------------------------------------------------------
  if (host === 'shp.ee' || /^s\.shopee\./.test(host) || /^shope\.ee$/.test(host)) {
    const t = tldAfter(host, 'shopee');
    return { marketplace: 'shopee', region: t ? SEA_TLD_REGION[t] : undefined, isShortLink: true };
  }
  const sh = host.match(/(?:^|\.)shopee\.([a-z.]+)$/);
  if (sh) return { marketplace: 'shopee', region: SEA_TLD_REGION[sh[1]] ?? sh[1], isShortLink: false };

  // --- Lazada -------------------------------------------------------------
  if (/^(s|c)\.lazada\./.test(host) || host === 'lzd.co') {
    const t = tldAfter(host, 'lazada');
    return { marketplace: 'lazada', region: t ? SEA_TLD_REGION[t] : undefined, isShortLink: true };
  }
  const lz = host.match(/(?:^|\.)lazada\.([a-z.]+)$/);
  if (lz) return { marketplace: 'lazada', region: SEA_TLD_REGION[lz[1]] ?? lz[1], isShortLink: false };

  // --- AliExpress ---------------------------------------------------------
  if (host === 'a.aliexpress.com' || host === 's.click.aliexpress.com' || host === 'click.aliexpress.com') {
    return { marketplace: 'aliexpress', isShortLink: true };
  }
  const ali = host.match(/(?:^|\.)aliexpress\.([a-z.]+)$/);
  if (ali) return { marketplace: 'aliexpress', region: ali[1] === 'us' ? 'us' : ali[1] === 'ru' ? 'ru' : undefined, isShortLink: false };

  // --- Temu ---------------------------------------------------------------
  if (host === 'temu.to' || host === 'share.temu.com') return { marketplace: 'temu', isShortLink: true };
  if (/(?:^|\.)temu\.com$/.test(host)) return { marketplace: 'temu', isShortLink: false };

  // --- Tokopedia ----------------------------------------------------------
  if (host === 'tokopedia.link' || host === 'tkp.me') return { marketplace: 'tokopedia', region: 'id', isShortLink: true };
  if (/(?:^|\.)tokopedia\.com$/.test(host)) return { marketplace: 'tokopedia', region: 'id', isShortLink: false };

  // --- eBay ---------------------------------------------------------------
  if (host === 'ebay.us' || host === 'ebay.to') return { marketplace: 'ebay', isShortLink: true };
  const eb = host.match(/(?:^|\.)ebay\.([a-z.]+)$/);
  if (eb) return { marketplace: 'ebay', region: AMAZON_TLD_REGION[eb[1]] ?? eb[1], isShortLink: false };

  // --- Walmart ------------------------------------------------------------
  if (host === 'walmrt.us') return { marketplace: 'walmart', region: 'us', isShortLink: true };
  const wm = host.match(/(?:^|\.)walmart\.(com|ca|com\.mx)$/);
  if (wm) return { marketplace: 'walmart', region: wm[1] === 'com' ? 'us' : wm[1] === 'ca' ? 'ca' : 'mx', isShortLink: false };

  // --- Etsy ---------------------------------------------------------------
  if (host === 'etsy.me') return { marketplace: 'etsy', isShortLink: true };
  if (/(?:^|\.)etsy\.com$/.test(host)) return { marketplace: 'etsy', isShortLink: false };

  if (GENERIC_SHORTENERS.test(host)) return { marketplace: 'generic', isShortLink: true };
  return { marketplace: 'generic', isShortLink: false };
}
