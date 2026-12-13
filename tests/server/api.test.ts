import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/index';
import { scanUrl, scanUploadedImage } from '../../server/scan';
import type { CaseSpec, ScanError } from '../../src/shared/types';
import { getDemoCases } from '../../src/api/demoCases';
import { PHONE_ORDER } from '../../src/data/phones';
import sharp from 'sharp';
import { fixture, infographicPng, mockNet, redCasePng, stripedCasePng, clearCasePng, svg } from './helpers';

async function routes() {
  const img = { headers: { 'content-type': 'image/png' } };
  return {
    'https://www.amazon.com/dp/B0DXYZ1234': { body: fixture('amazon.html') },
    // Gallery: infographic first, clean clear-case shot second, square object third
    'https://m.media-amazon.com/images/I/71mainBBB.jpg': { ...img, body: await infographicPng() },
    'https://m.media-amazon.com/images/I/81backDDD.jpg': { ...img, body: await clearCasePng() },
    // A square (non phone-shaped) object: should lose to the clean case shot
    'https://m.media-amazon.com/images/I/61sideEEE.jpg': { ...img, body: await sharp(svg('<rect x="150" y="300" width="300" height="300" fill="#c62828"/>')).png().toBuffer() },
    'https://m.media-amazon.com/images/I/61thumbCCC.jpg': { status: 404, body: '' },
    'https://m.media-amazon.com/images/I/81clearAAA.jpg': { status: 404, body: '' },
    'https://amzn.to/abc': { status: 301, headers: { location: 'https://www.amazon.com/dp/B0DXYZ1234?tag=x' } },
    'https://www.amazon.com/dp/B0BLOCKED1': { status: 503, body: fixture('amazon-captcha.html') },
    'https://cdn.example.com/case.png': { ...img, body: await redCasePng() },
    'https://cdn.example.com/page.html': { body: '<html></html>' },
  };
}

describe('scan pipeline (mocked marketplace)', () => {
  it('scans an Amazon listing end-to-end', async () => {
    const { net } = mockNet(await routes());
    const stages: string[] = [];
    const spec = await scanUrl('https://www.amazon.com/Crystal-Case/dp/B0DXYZ1234?ref=x', { net }, {
      preferredModel: 'iphone-18-pro',
      onStage: (s) => stages.push(s),
    });
    expect(stages).toEqual(['resolving', 'fetching', 'extracting', 'analyzing', 'segmenting', 'fitting', 'done']);
    expect(spec.source.marketplace).toBe('amazon');
    expect(spec.source.title).toMatch(/Crystal Clear Case/);
    expect(spec.source.price).toBe('$15.99');
    expect(spec.source.imageUrls[0]).toBe('/api/image?url=' + encodeURIComponent('https://m.media-amazon.com/images/I/71mainBBB.jpg'));
    expect(spec.compatibleModels).toEqual(['iphone-18-pro', 'iphone-18-pro-max']);
    expect(spec.suggestedModel).toBe('iphone-18-pro');
    expect(spec.style).toBe('clear');
    expect(spec.features.magsafeRing).toBe(true);
    expect(spec.features.cornerBumpers).toBe(true);
    expect(spec.notes.join('\n')).toMatch(/Found \d+ product images on Amazon \(US\)/);
    expect(spec.notes.join('\n')).toMatch(/Selected image 2/);
    expect(spec.notes.join('\n')).toMatch(/Detected: clear TPU, MagSafe ring/);
    expect(spec.confidence).toBeGreaterThan(0.5);
  });

  it('expands short links', async () => {
    const { net } = mockNet(await routes());
    const spec = await scanUrl('https://amzn.to/abc', { net });
    expect(spec.source.url).toBe('https://www.amazon.com/dp/B0DXYZ1234');
    expect(spec.notes[0]).toMatch(/Expanded short link/);
  });

  it('returns a blocked ScanError with partial data', async () => {
    const { net } = mockNet(await routes());
    const err = await scanUrl('https://www.amazon.com/Clear-Case-iPhone-18-Pro-Max/dp/B0BLOCKED1', { net }).catch((e) => e);
    expect(err.code).toBe('blocked');
    const body = err.toJSON() as ScanError;
    expect(body.hint).toMatch(/upload a screenshot/i);
    expect(body.partial?.source?.title).toBe('Clear Case iPhone 18 Pro Max');
    expect(body.partial?.compatibleModels).toEqual(['iphone-18-pro-max']);
    expect(body.partial?.source?.imageUrls).toEqual([]);
  });

  it('analyses uploaded photos', async () => {
    const spec = await scanUploadedImage(await stripedCasePng(), { title: 'Wave art case iPhone 18 Pro Max', preferredModel: 'iphone-18-pro' });
    expect(spec.source.marketplace).toBe('upload');
    expect(spec.style).toBe('printed');
    expect(spec.suggestedModel).toBe('iphone-18-pro-max');
    expect(spec.textures.back).toMatch(/^data:image\/png;base64,/);
  });
});

describe('HTTP API', () => {
  let server: Server;
  let base = '';
  beforeAll(async () => {
    const { net } = mockNet(await routes());
    const app = createApp({ net, renderPage: null, log: () => {}, scanRateLimit: 1000 });
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('GET /api/health', async () => {
    const r = await fetch(`${base}/api/health`);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, playwright: false });
  });

  it('POST /api/scan validates input', async () => {
    const r = await fetch(`${base}/api/scan`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'nope' }) });
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ code: 'invalid_url' });
    const r2 = await fetch(`${base}/api/scan`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' });
    expect(r2.status).toBe(400);
  });

  it('POST /api/scan returns a CaseSpec and caches it', async () => {
    const body = JSON.stringify({ url: 'https://www.amazon.com/dp/B0DXYZ1234', preferredModel: 'iphone-18-pro-max' });
    const r = await fetch(`${base}/api/scan`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    expect(r.status).toBe(200);
    const spec = (await r.json()) as CaseSpec;
    expect(spec.suggestedModel).toBe('iphone-18-pro-max');
    const t0 = Date.now();
    const again = await fetch(`${base}/api/scan`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    expect(((await again.json()) as CaseSpec).id).toBe(spec.id);
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it('POST /api/scan maps blocked to 502 with ScanError body', async () => {
    const r = await fetch(`${base}/api/scan`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'https://www.amazon.com/dp/B0BLOCKED1' }) });
    expect(r.status).toBe(502);
    expect(await r.json()).toMatchObject({ code: 'blocked' });
  });

  it('GET /api/scan/stream emits stage events then result', async () => {
    const r = await fetch(`${base}/api/scan/stream?url=${encodeURIComponent('https://www.amazon.com/dp/B0DXYZ1234?x=1')}&preferredModel=iphone-18-pro`);
    expect(r.headers.get('content-type')).toMatch(/text\/event-stream/);
    const text = await r.text();
    const events = [...text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => ({ event: m[1], data: JSON.parse(m[2]) }));
    const stages = events.filter((e) => e.event === 'stage').map((e) => e.data.stage);
    expect(stages[0]).toBe('resolving');
    expect(stages).toContain('segmenting');
    expect(stages[stages.length - 1]).toBe('done');
    const last = events[events.length - 1];
    expect(last.event).toBe('result');
    expect(last.data.source.marketplace).toBe('amazon');
  });

  it('GET /api/scan/stream emits an error event for bad input', async () => {
    const text = await (await fetch(`${base}/api/scan/stream?url=${encodeURIComponent('javascript:alert(1)')}`)).text();
    expect(text).toMatch(/event: error\ndata: \{.*"code":"invalid_url"/);
  });

  it('POST /api/scan/image accepts a multipart upload', async () => {
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array(await redCasePng())], { type: 'image/png' }), 'case.png');
    form.append('title', 'Red silicone case iPhone 18');
    form.append('preferredModel', 'iphone-18');
    const r = await fetch(`${base}/api/scan/image`, { method: 'POST', body: form });
    expect(r.status).toBe(200);
    const spec = (await r.json()) as CaseSpec;
    expect(spec.source.marketplace).toBe('upload');
    expect(spec.style).toBe('solid');
    expect(spec.suggestedModel).toBe('iphone-18');
    expect(spec.material.baseColor).toBe('#c62828');
  });

  it('POST /api/scan/image rejects non-images', async () => {
    const form = new FormData();
    form.append('image', new Blob(['hello'], { type: 'text/plain' }), 'x.txt');
    const r = await fetch(`${base}/api/scan/image`, { method: 'POST', body: form });
    expect(r.status).toBe(400);
  });

  it('GET /api/image proxies images with cache headers and blocks SSRF', async () => {
    const ok = await fetch(`${base}/api/image?url=${encodeURIComponent('https://cdn.example.com/case.png')}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/png');
    expect(ok.headers.get('cache-control')).toMatch(/max-age=\d+/);
    expect(ok.headers.get('access-control-allow-origin')).toBe('*');
    for (const bad of ['http://127.0.0.1/x.png', 'http://169.254.169.254/latest', 'file:///etc/passwd', 'http://localhost:8787/api/health', 'not a url']) {
      const r = await fetch(`${base}/api/image?url=${encodeURIComponent(bad)}`);
      expect(r.status, bad).toBe(400);
    }
    const html = await fetch(`${base}/api/image?url=${encodeURIComponent('https://cdn.example.com/page.html')}`);
    expect(html.status).toBe(415);
  });
});

describe('demo cases (client-side)', () => {
  it('returns 8 original demo specs for all models, without a DOM', async () => {
    const demos = await getDemoCases();
    expect(demos).toHaveLength(8);
    const styles = demos.map((d) => d.style);
    expect(styles).toEqual(expect.arrayContaining(['clear', 'tinted', 'frosted', 'solid', 'leather', 'rugged', 'printed']));
    for (const d of demos) {
      expect(d.compatibleModels).toEqual(PHONE_ORDER);
      expect(d.id).toMatch(/^demo-/);
      expect(d.material.baseColor).toMatch(/^#[0-9a-f]{6}$/);
    }
    const printed = demos.find((d) => d.style === 'printed')!;
    expect(printed.textures.back).toMatch(/^data:image\//);
    expect(new Set(demos.map((d) => d.id)).size).toBe(8);
  });
});
