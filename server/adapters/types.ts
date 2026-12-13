import type { Marketplace } from '../../src/shared/types';
import type { Net } from '../lib/net';
import type { ParsedProductUrl } from '../lib/url';

/** Normalised product data every adapter returns. */
export interface ProductData {
  title: string;
  brand?: string;
  price?: string;
  currency?: string;
  rating?: number;
  images: string[];
  variants?: string[];
  description?: string;
}

export type FetchVia = 'direct' | 'api' | 'playwright';

export interface AdapterResult extends ProductData {
  via: FetchVia;
  finalUrl: string;
  notes: string[];
}

export interface RenderedPage {
  html: string;
  url: string;
  /** JSON responses captured while the page loaded (only those matching captureJson). */
  json: Array<{ url: string; body: unknown }>;
}

export type RenderPageFn = (
  url: string,
  opts: { region?: string; captureJson?: RegExp; waitForSelector?: string; signal?: AbortSignal },
) => Promise<RenderedPage | null>;

export interface AdapterContext {
  net: Net;
  signal?: AbortSignal;
  /** Headless browser fallback; undefined when Playwright is unavailable. */
  renderPage?: RenderPageFn;
}

export interface Adapter {
  marketplace: Marketplace;
  scrape(p: ParsedProductUrl, ctx: AdapterContext): Promise<AdapterResult>;
}

export type HtmlParser = (html: string, pageUrl: string, p?: ParsedProductUrl) => Partial<ProductData>;

/** Raised by adapters when no usable data could be fetched. Carries partial data. */
export class AdapterError extends Error {
  readonly code: 'blocked' | 'not_found' | 'no_images' | 'timeout';
  readonly partial: Partial<ProductData>;
  readonly notes: string[];
  constructor(code: AdapterError['code'], message: string, partial: Partial<ProductData> = {}, notes: string[] = []) {
    super(message);
    this.name = 'AdapterError';
    this.code = code;
    this.partial = partial;
    this.notes = notes;
  }
}
