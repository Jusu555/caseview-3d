/**
 * Short-link expansion (a.co, amzn.to, s.shopee.*, shp.ee, s.lazada.*, c.lazada.*, bit.ly, ...).
 * Redirects are followed MANUALLY, max 5 hops, with the SSRF guard re-checked on every hop.
 * Some shorteners answer 200 with a JS / meta-refresh redirect; those are parsed too.
 */
import { ScanFailure, UnsafeUrlError } from './errors';
import { browserHeaders, type Net } from './net';
import { parseProductUrl, type ParsedProductUrl } from './url';

const MAX_HOPS = 5;

function extractClientRedirect(html: string, base: string): string | null {
  const patterns = [
    /<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["']?\s*\d+\s*;\s*url=([^"'>\s]+)/i,
    /window\.location(?:\.href)?\s*=\s*["']([^"']+)["']/i,
    /location\.replace\(\s*["']([^"']+)["']\s*\)/i,
    /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i,
    /<meta[^>]+property=["']og:url["'][^>]*content=["']([^"']+)["']/i,
    /"(?:redirectUrl|redirect_url|targetUrl|target_url)"\s*:\s*"(https?:[^"]+)"/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m) {
      const raw = m[1].replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
      try {
        const next = new URL(raw, base).toString();
        if (next !== base) return next;
      } catch {
        /* ignore */
      }
    }
  }
  return null;
}

export interface ResolveResult {
  parsed: ParsedProductUrl;
  /** Number of redirect hops followed (0 if not a short link). */
  hops: number;
}

/** Expand a short link to the real product URL and parse it. Non-short links are returned as-is. */
export async function resolveProductUrl(input: string, net: Net, signal?: AbortSignal): Promise<ResolveResult> {
  let parsed = parseProductUrl(input);
  if (!parsed.isShortLink) return { parsed, hops: 0 };

  let current = parsed.url;
  let hops = 0;
  try {
    while (hops < MAX_HOPS) {
      const res = await net.request(current, {
        headers: browserHeaders(parsed.region),
        followRedirects: false,
        timeoutMs: 8000,
        maxBytes: 1024 * 1024,
        signal,
      });
      const loc = res.headers.get('location');
      let next: string | null = null;
      if (res.status >= 300 && res.status < 400 && loc) next = new URL(loc, current).toString();
      else if (res.status === 200 && parsed.isShortLink) next = extractClientRedirect(res.text(), current);
      if (!next) break;
      hops++;
      current = next;
      const p = parseProductUrl(current);
      parsed = p;
      // Stop as soon as we land on a real product URL with known IDs (or any non-shortener page
      // that is not itself redirecting further — checked on the next loop iteration).
      if (!p.isShortLink && Object.keys(p.ids).length) return { parsed, hops };
    }
  } catch (err) {
    if (err instanceof UnsafeUrlError) throw new ScanFailure('invalid_url', `Short link points to a disallowed address: ${err.message}`);
    if (err instanceof ScanFailure) throw err;
    if ((err as Error)?.name === 'TimeoutError' || (err as Error)?.name === 'AbortError') {
      throw new ScanFailure('timeout', 'Timed out while expanding the short link.', {
        hint: 'Open the link in your browser and paste the full product URL instead.',
      });
    }
    throw new ScanFailure('not_found', 'Could not expand the short link.', {
      hint: 'Open the link in your browser and paste the full product URL instead.',
    });
  }
  if (hops >= MAX_HOPS && parsed.isShortLink) {
    throw new ScanFailure('invalid_url', 'Too many redirects while expanding the short link.');
  }
  if (parsed.isShortLink) {
    throw new ScanFailure('not_found', 'Could not expand the short link.', {
      hint: 'Open the link in your browser and paste the full product URL instead.',
    });
  }
  return { parsed, hops };
}
