/**
 * Optional headless-Chromium fallback. Playwright is NOT a project dependency: it is loaded
 * lazily (createRequire honours NODE_PATH for global installs, then dynamic import) and the
 * scanner degrades gracefully when it's missing. Disable with SCANNER_PLAYWRIGHT=0.
 */
import { createRequire } from 'node:module';
import type { RenderedPage, RenderPageFn } from '../adapters/types';
import { assertPublicUrl, checkUrlShape } from './ssrf';
import { DESKTOP_UA } from './net';

/* eslint-disable @typescript-eslint/no-explicit-any */
type PW = any;

let pwPromise: Promise<PW | null> | null = null;
let browserPromise: Promise<any> | null = null;
let idleTimer: NodeJS.Timeout | null = null;
let active = 0;

async function loadPlaywright(): Promise<PW | null> {
  if (process.env.SCANNER_PLAYWRIGHT === '0') return null;
  try {
    const req = createRequire(import.meta.url);
    return req('playwright');
  } catch {
    /* try ESM */
  }
  try {
    const name = 'playwright';
    return await import(/* @vite-ignore */ name);
  } catch {
    return null;
  }
}

export async function isPlaywrightAvailable(): Promise<boolean> {
  pwPromise ??= loadPlaywright();
  return (await pwPromise) !== null;
}

async function getBrowser(): Promise<any | null> {
  pwPromise ??= loadPlaywright();
  const pw = await pwPromise;
  if (!pw?.chromium) return null;
  browserPromise ??= pw.chromium.launch({ headless: true, args: ['--disable-dev-shm-usage', '--no-sandbox'] }).catch((e: unknown) => {
    browserPromise = null;
    throw e;
  });
  return browserPromise;
}

function scheduleIdleClose() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    if (active > 0 || !browserPromise) return;
    const b = await browserPromise.catch(() => null);
    browserPromise = null;
    await b?.close().catch(() => {});
  }, 60_000);
  idleTimer.unref?.();
}

export async function closeBrowser(): Promise<void> {
  if (idleTimer) clearTimeout(idleTimer);
  const b = browserPromise ? await browserPromise.catch(() => null) : null;
  browserPromise = null;
  await b?.close().catch(() => {});
}

const LOCALE: Record<string, string> = { sg: 'en-SG', ph: 'en-PH', my: 'en-MY', id: 'id-ID', vn: 'vi-VN', th: 'th-TH', tw: 'zh-TW' };

export const renderPage: RenderPageFn = async (url, opts) => {
  await assertPublicUrl(url);
  let browser: any;
  try {
    browser = await getBrowser();
  } catch {
    return null;
  }
  if (!browser) return null;
  active++;
  let context: any;
  try {
    context = await browser.newContext({
      userAgent: DESKTOP_UA,
      locale: (opts.region && LOCALE[opts.region]) || 'en-US',
      viewport: { width: 1366, height: 900 },
      javaScriptEnabled: true,
    });
    const page = await context.newPage();
    const captured: RenderedPage['json'] = [];
    await page.route('**/*', (route: any) => {
      const req = route.request();
      const type = req.resourceType();
      if (type === 'font' || type === 'media' || type === 'image' || type === 'stylesheet') return route.abort();
      try {
        checkUrlShape(req.url()); // block literal private IPs / localhost from page scripts
      } catch {
        return route.abort();
      }
      return route.continue();
    });
    if (opts.captureJson) {
      page.on('response', async (res: any) => {
        try {
          if (!opts.captureJson!.test(res.url())) return;
          const body = await res.json();
          captured.push({ url: res.url(), body });
        } catch {
          /* ignore non-JSON */
        }
      });
    }
    const onAbort = () => context?.close().catch(() => {});
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15_000 });
    // Main-frame redirects may have moved us elsewhere: re-check the final URL.
    await assertPublicUrl(page.url());
    if (opts.waitForSelector) await page.waitForSelector(opts.waitForSelector, { timeout: 5000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    const html: string = await page.content();
    opts.signal?.removeEventListener('abort', onAbort);
    return { html, url: page.url(), json: captured };
  } catch {
    return null;
  } finally {
    active--;
    await context?.close().catch(() => {});
    scheduleIdleClose();
  }
};
