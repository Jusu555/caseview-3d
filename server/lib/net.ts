/**
 * Network layer: SSRF-checked fetch with manual redirects, timeouts and byte limits.
 * All outbound HTTP from the scanner goes through a Net instance so tests can
 * inject a mock fetch + DNS lookup.
 */
import { assertPublicUrl, defaultLookup, type LookupFn } from './ssrf';

export type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

export interface NetRequest {
  method?: 'GET' | 'HEAD' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Abort and throw if the body exceeds this many bytes. */
  maxBytes?: number;
  signal?: AbortSignal;
  /** Follow redirects (each hop SSRF-checked). Default true. */
  followRedirects?: boolean;
  maxRedirects?: number;
}

export interface NetResponse {
  status: number;
  /** Final URL after redirects. */
  url: string;
  headers: Headers;
  body: Buffer;
  /** Every URL visited, starting with the request URL. */
  chain: string[];
  text(): string;
  json<T = unknown>(): T;
}

export class BodyTooLargeError extends Error {
  constructor() {
    super('Response body too large');
    this.name = 'BodyTooLargeError';
  }
}

export const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

const LANG_BY_REGION: Record<string, string> = {
  sg: 'en-SG,en;q=0.9',
  ph: 'en-PH,en;q=0.9,fil;q=0.8',
  my: 'en-MY,en;q=0.9,ms;q=0.8',
  id: 'id-ID,id;q=0.9,en;q=0.8',
  vn: 'vi-VN,vi;q=0.9,en;q=0.8',
  th: 'th-TH,th;q=0.9,en;q=0.8',
  tw: 'zh-TW,zh;q=0.9,en;q=0.8',
  uk: 'en-GB,en;q=0.9',
  de: 'de-DE,de;q=0.9,en;q=0.8',
  fr: 'fr-FR,fr;q=0.9,en;q=0.8',
  jp: 'ja-JP,ja;q=0.9,en;q=0.8',
  br: 'pt-BR,pt;q=0.9,en;q=0.8',
  mx: 'es-MX,es;q=0.9,en;q=0.8',
};

export function browserHeaders(region?: string, kind: 'html' | 'json' | 'image' = 'html'): Record<string, string> {
  const accept =
    kind === 'html'
      ? 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
      : kind === 'json'
        ? 'application/json, text/plain, */*'
        : 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8';
  const h: Record<string, string> = {
    'User-Agent': DESKTOP_UA,
    Accept: accept,
    'Accept-Language': (region && LANG_BY_REGION[region]) || 'en-US,en;q=0.9',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    'Sec-Ch-Ua': '"Chromium";v="142", "Google Chrome";v="142", "Not_A Brand";v="99"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
  };
  if (kind === 'html') {
    h['Sec-Fetch-Dest'] = 'document';
    h['Sec-Fetch-Mode'] = 'navigate';
    h['Sec-Fetch-Site'] = 'none';
    h['Sec-Fetch-User'] = '?1';
    h['Upgrade-Insecure-Requests'] = '1';
  } else {
    h['Sec-Fetch-Dest'] = kind === 'image' ? 'image' : 'empty';
    h['Sec-Fetch-Mode'] = kind === 'image' ? 'no-cors' : 'cors';
    h['Sec-Fetch-Site'] = 'same-origin';
  }
  return h;
}

async function readLimited(res: Response, maxBytes: number): Promise<Buffer> {
  const len = Number(res.headers.get('content-length') || 0);
  if (len && len > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new BodyTooLargeError();
  }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLargeError();
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

export interface Net {
  request(url: string, opts?: NetRequest): Promise<NetResponse>;
  lookup: LookupFn;
}

export function createNet(deps: { fetchImpl?: FetchImpl; lookup?: LookupFn } = {}): Net {
  const fetchImpl: FetchImpl = deps.fetchImpl ?? ((i, init) => globalThis.fetch(i, init));
  const lookup = deps.lookup ?? defaultLookup;

  async function request(url: string, opts: NetRequest = {}): Promise<NetResponse> {
    const timeoutMs = opts.timeoutMs ?? 12_000;
    const maxBytes = opts.maxBytes ?? 8 * 1024 * 1024;
    const maxRedirects = opts.followRedirects === false ? 0 : (opts.maxRedirects ?? 5);
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = opts.signal ? AbortSignal.any([opts.signal, timeoutSignal]) : timeoutSignal;

    const chain: string[] = [];
    let current = url;
    let method = opts.method ?? 'GET';
    let body = opts.body;
    for (let hop = 0; ; hop++) {
      const safe = await assertPublicUrl(current, lookup);
      chain.push(safe.toString());
      const res = await fetchImpl(safe.toString(), {
        method,
        headers: opts.headers,
        body,
        redirect: 'manual',
        signal,
      });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc && opts.followRedirects !== false) {
        await res.body?.cancel().catch(() => {});
        if (hop >= maxRedirects) throw new Error('Too many redirects');
        current = new URL(loc, safe).toString();
        if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
          method = 'GET';
          body = undefined;
        }
        continue;
      }
      const buf = method === 'HEAD' ? Buffer.alloc(0) : await readLimited(res, maxBytes);
      const finalUrl = safe.toString();
      return {
        status: res.status,
        url: finalUrl,
        headers: res.headers,
        body: buf,
        chain,
        text: () => buf.toString('utf8'),
        json: <T>() => JSON.parse(buf.toString('utf8')) as T,
      };
    }
  }

  return { request, lookup };
}

/** Strip query/fragment for logging (privacy: never log full user URLs). */
export function redactUrl(u: string): string {
  try {
    const x = new URL(u);
    return `${x.protocol}//${x.host}${x.pathname.length > 60 ? x.pathname.slice(0, 60) + '…' : x.pathname}`;
  } catch {
    return '[invalid url]';
  }
}
