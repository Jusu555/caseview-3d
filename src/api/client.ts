/**
 * Browser-side client for the scanning API (server/index.ts).
 *
 *  - scanUrl:    streams progress over SSE (GET /api/scan/stream) and falls back to POST /api/scan.
 *  - scanImage:  multipart upload to POST /api/scan/image; if no scanner server is reachable
 *                (static hosting) the photo is analysed in the browser instead.
 *  - detectMarketplace: instant hostname-based detection.
 *  - listDemoCases: 8 built-in demo CaseSpecs generated client-side (no server needed).
 *
 * Aborting via `signal` rejects with a DOMException named 'AbortError'.
 * Every other failure resolves to `{ ok: false, error: ScanError }`.
 */
import type { CaseSpec, Marketplace, PhoneModelId, ScanError, ScanStage } from '../shared/types';
import { detectMarketplaceInfo, MARKETPLACE_LABELS } from './marketplace';

export interface ScanOptions {
  preferredModel?: PhoneModelId;
  /** Progress callback; the API streams stages via SSE when available. */
  onStage?: (stage: ScanStage, message: string) => void;
  signal?: AbortSignal;
}

export type ScanResult = { ok: true; spec: CaseSpec } | { ok: false; error: ScanError };

export { MARKETPLACE_LABELS };

/** Base URL of the scanner API ('' = same origin; set VITE_API_BASE for a separate host). */
export const API_BASE: string = (() => {
  try {
    const v = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE;
    return v ? v.replace(/\/$/, '') : '';
  } catch {
    return '';
  }
})();

const UNREACHABLE: ScanError = {
  error: 'The scanning server is unreachable.',
  code: 'internal',
  hint: 'Try one of the demo cases, or upload a photo of the case (it can be analysed in your browser).',
};

function abortError(): DOMException {
  return new DOMException('Scan aborted', 'AbortError');
}

/** URL for loading a marketplace image through the CORS-safe proxy (usable as a WebGL texture). */
export function proxiedImageUrl(url: string): string {
  if (url.startsWith('data:') || url.startsWith('/api/image')) return url;
  return `${API_BASE}/api/image?url=${encodeURIComponent(url)}`;
}

/** Resolve a server-relative URL (e.g. CaseSpec.source.imageUrls) against API_BASE. */
export function resolveApiUrl(u: string): string {
  return u.startsWith('/api/') ? `${API_BASE}${u}` : u;
}

/** Quick client-side check: does this look like a link we can scan? */
export function isLikelyProductUrl(input: string): boolean {
  return /https?:\/\/\S+\.\S+/i.test(input) || /^[\w-]+(\.[\w-]+)+\/\S*/.test(input.trim());
}

function isScanError(x: unknown): x is ScanError {
  return !!x && typeof x === 'object' && typeof (x as ScanError).error === 'string' && typeof (x as ScanError).code === 'string';
}

function isCaseSpec(x: unknown): x is CaseSpec {
  return !!x && typeof x === 'object' && typeof (x as CaseSpec).id === 'string' && !!(x as CaseSpec).material;
}

async function readJson(res: Response): Promise<unknown | undefined> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json')) return undefined;
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

type SseOutcome = { kind: 'result'; result: ScanResult } | { kind: 'unavailable' };

function scanViaSse(url: string, opts: ScanOptions): Promise<SseOutcome> {
  return new Promise((resolve, reject) => {
    const qs = new URLSearchParams({ url });
    if (opts.preferredModel) qs.set('preferredModel', opts.preferredModel);
    const es = new EventSource(`${API_BASE}/api/scan/stream?${qs.toString()}`);
    let gotEvent = false;
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      es.close();
      opts.signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => finish(() => reject(abortError()));
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    es.addEventListener('open', () => {
      gotEvent = true;
    });
    es.addEventListener('stage', (ev) => {
      gotEvent = true;
      try {
        const { stage, message } = JSON.parse((ev as MessageEvent).data) as { stage: ScanStage; message: string };
        opts.onStage?.(stage, message);
      } catch {
        /* ignore malformed stage */
      }
    });
    es.addEventListener('result', (ev) => {
      try {
        const spec = JSON.parse((ev as MessageEvent).data) as CaseSpec;
        finish(() => resolve({ kind: 'result', result: { ok: true, spec } }));
      } catch {
        finish(() => resolve({ kind: 'result', result: { ok: false, error: { error: 'Malformed scan result.', code: 'internal' } } }));
      }
    });
    // Named 'error' events carry a ScanError; bare 'error' events are connection failures.
    es.addEventListener('error', (ev) => {
      const data = (ev as MessageEvent).data;
      if (typeof data === 'string' && data) {
        try {
          const err = JSON.parse(data) as ScanError;
          finish(() => resolve({ kind: 'result', result: { ok: false, error: isScanError(err) ? err : { error: 'Scan failed.', code: 'internal' } } }));
          return;
        } catch {
          /* fall through */
        }
      }
      if (!gotEvent) finish(() => resolve({ kind: 'unavailable' }));
      else
        finish(() =>
          resolve({ kind: 'result', result: { ok: false, error: { error: 'Lost connection to the scanner.', code: 'internal', hint: 'Please try again.' } } }),
        );
    });
  });
}

async function scanViaPost(url: string, opts: ScanOptions): Promise<ScanResult> {
  opts.onStage?.('resolving', 'Resolving link…');
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ url, preferredModel: opts.preferredModel }),
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    return { ok: false, error: UNREACHABLE };
  }
  const body = await readJson(res);
  if (res.ok && isCaseSpec(body)) {
    opts.onStage?.('done', 'Case ready');
    return { ok: true, spec: body };
  }
  if (isScanError(body)) return { ok: false, error: body };
  return { ok: false, error: UNREACHABLE };
}

export async function scanUrl(url: string, opts: ScanOptions = {}): Promise<ScanResult> {
  if (opts.signal?.aborted) throw abortError();
  const trimmed = (url ?? '').trim();
  if (!trimmed) return { ok: false, error: { error: 'Please paste a product link.', code: 'invalid_url' } };
  if (!detectMarketplaceInfo(trimmed.match(/https?:\/\/\S+/i)?.[0] ?? trimmed)) {
    return { ok: false, error: { error: 'That does not look like a valid link.', code: 'invalid_url' } };
  }
  if (typeof EventSource !== 'undefined') {
    const out = await scanViaSse(trimmed, opts);
    if (out.kind === 'result') return out.result;
  }
  return scanViaPost(trimmed, opts);
}

export async function scanImage(file: File, opts: ScanOptions & { title?: string } = {}): Promise<ScanResult> {
  if (opts.signal?.aborted) throw abortError();
  if (!file || !/^image\//.test(file.type || 'image/')) {
    return { ok: false, error: { error: 'Please choose a JPEG, PNG or WebP image.', code: 'invalid_url' } };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, error: { error: 'Image is too large (max 10 MB).', code: 'invalid_url' } };
  }
  opts.onStage?.('fetching', 'Uploading photo…');
  const form = new FormData();
  form.append('image', file, file.name || 'case.jpg');
  if (opts.title) form.append('title', opts.title);
  if (opts.preferredModel) form.append('preferredModel', opts.preferredModel);
  let res: Response | null = null;
  try {
    res = await fetch(`${API_BASE}/api/scan/image`, { method: 'POST', body: form, signal: opts.signal });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    res = null;
  }
  if (res) {
    const body = await readJson(res);
    if (res.ok && isCaseSpec(body)) {
      opts.onStage?.('analyzing', 'Analysing photo…');
      opts.onStage?.('done', 'Case ready');
      return { ok: true, spec: body };
    }
    if (isScanError(body)) return { ok: false, error: body };
  }
  // No scanner server (e.g. static hosting): analyse in the browser.
  try {
    const { analyseImageInBrowser } = await import('./localScan');
    const spec = await analyseImageInBrowser(file, opts);
    return { ok: true, spec };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    return { ok: false, error: { error: 'Could not analyse that image.', code: 'internal', hint: 'Try a clearer photo of the case back on a plain background.' } };
  }
}

/** Detect marketplace from a URL client-side for instant UI feedback. */
export function detectMarketplace(url: string): Marketplace | null {
  if (!url || !url.trim()) return null;
  const candidate = url.match(/https?:\/\/\S+/i)?.[0] ?? url.trim();
  if (/\s/.test(candidate)) return null;
  return detectMarketplaceInfo(candidate)?.marketplace ?? null;
}

/** Built-in demo cases so the site works offline / when marketplaces block scraping. */
export async function listDemoCases(): Promise<CaseSpec[]> {
  const { getDemoCases } = await import('./demoCases');
  return getDemoCases();
}
