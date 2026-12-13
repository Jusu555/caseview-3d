/**
 * CaseView 3D scanning API.
 *
 *   GET  /api/health
 *   POST /api/scan                {url, preferredModel}            -> CaseSpec | ScanError
 *   GET  /api/scan/stream?url=&preferredModel=   (SSE: stage*, then result | error)
 *   POST /api/scan/image          multipart: image, title?, preferredModel?  -> CaseSpec | ScanError
 *   GET  /api/image?url=          SSRF-guarded image proxy (for WebGL textures)
 *
 * In production (NODE_ENV=production) the built frontend in dist/ is served with SPA fallback.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type { CaseSpec, PhoneModelId, ScanError, ScanStage } from '../src/shared/types';
import { closeBrowser, isPlaywrightAvailable, renderPage } from './lib/browser';
import { LruCache, RateLimiter } from './lib/cache';
import { ScanFailure, toScanFailure, UnsafeUrlError } from './lib/errors';
import { BodyTooLargeError, browserHeaders, createNet, redactUrl, type Net } from './lib/net';
import { checkUrlShape } from './lib/ssrf';
import { parseProductUrl } from './lib/url';
import { sanitizeModel, scanUploadedImage, scanUrl, type ScanDeps } from './scan';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_UPLOAD = 10 * 1024 * 1024;
const MAX_PROXY_BYTES = 10 * 1024 * 1024;

export interface AppOptions {
  net?: Net;
  /** Set to null to disable the headless browser fallback. */
  renderPage?: ScanDeps['renderPage'] | null;
  scanRateLimit?: number;
  serveStatic?: boolean;
  log?: (msg: string) => void;
}

function sendError(res: Response, failure: ScanFailure) {
  if (!res.headersSent) res.status(failure.status).json(failure.toJSON());
}

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createApp(opts: AppOptions = {}) {
  const net = opts.net ?? createNet();
  const deps: ScanDeps = { net, renderPage: opts.renderPage === null ? undefined : (opts.renderPage ?? renderPage) };
  const log = opts.log ?? ((m: string) => console.log(`[scan] ${m}`));
  const scanCache = new LruCache<CaseSpec>(200, 30 * 60 * 1000);
  const failCache = new LruCache<ScanFailure>(200, 2 * 60 * 1000);
  const imageCache = new LruCache<{ type: string; body: Buffer }>(400, 60 * 60 * 1000, 96 * 1024 * 1024);
  const scanLimiter = new RateLimiter(opts.scanRateLimit ?? 20, 60_000);
  const imageLimiter = new RateLimiter(600, 60_000);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY ?? 'loopback');
  app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true }));
  app.use(express.json({ limit: '64kb' }));

  const limitScans = (req: Request, res: Response, next: NextFunction) => {
    const wait = scanLimiter.check(clientIp(req));
    if (wait) {
      res.setHeader('Retry-After', String(wait));
      const body: ScanError = { error: `Too many scans — please wait ${wait}s and try again.`, code: 'internal' };
      res.status(429).json(body);
      return;
    }
    next();
  };

  app.get('/api/health', async (_req, res) => {
    res.json({ ok: true, service: 'caseview-scanner', uptime: Math.round(process.uptime()), playwright: deps.renderPage ? await isPlaywrightAvailable() : false });
  });

  function cacheKey(url: string, model?: PhoneModelId): string {
    return `${parseProductUrl(url).url}|${model ?? ''}`;
  }

  async function runScan(url: string, model: PhoneModelId | undefined, onStage?: (s: ScanStage, m: string) => void, signal?: AbortSignal) {
    const key = cacheKey(url, model); // throws invalid_url early
    const hit = scanCache.get(key);
    if (hit) {
      onStage?.('done', 'Loaded from cache');
      return { spec: hit, cached: true };
    }
    const failed = failCache.get(key);
    if (failed) throw failed;
    const t0 = Date.now();
    try {
      const spec = await scanUrl(url, deps, { preferredModel: model, onStage, signal });
      scanCache.set(key, spec);
      log(`ok ${redactUrl(url)} ${spec.source.marketplace} style=${spec.style} ${Date.now() - t0}ms`);
      return { spec, cached: false };
    } catch (err) {
      const f = toScanFailure(err);
      if (f.code === 'blocked' || f.code === 'not_found') failCache.set(key, f);
      log(`fail ${redactUrl(url)} ${f.code} ${Date.now() - t0}ms`);
      throw f;
    }
  }

  app.post('/api/scan', limitScans, async (req, res) => {
    const body = (req.body ?? {}) as { url?: unknown; preferredModel?: unknown };
    if (typeof body.url !== 'string' || !body.url.trim()) {
      return sendError(res, new ScanFailure('invalid_url', 'Please paste a product link.'));
    }
    const ac = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) ac.abort();
    });
    try {
      const { spec } = await runScan(body.url, sanitizeModel(body.preferredModel), undefined, ac.signal);
      res.json(spec);
    } catch (err) {
      sendError(res, toScanFailure(err));
    }
  });

  app.get('/api/scan/stream', limitScans, async (req, res) => {
    const url = typeof req.query.url === 'string' ? req.query.url : '';
    const model = sanitizeModel(req.query.preferredModel);
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    const send = (event: string, data: unknown) => {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    res.write('retry: 600000\n\n'); // discourage auto-reconnect
    const ac = new AbortController();
    const heartbeat = setInterval(() => !res.writableEnded && res.write(': keep-alive\n\n'), 15_000);
    res.on('close', () => {
      clearInterval(heartbeat);
      if (!res.writableEnded) ac.abort();
    });
    try {
      if (!url.trim()) throw new ScanFailure('invalid_url', 'Please paste a product link.');
      const { spec } = await runScan(url, model, (stage, message) => send('stage', { stage, message }), ac.signal);
      send('result', spec);
    } catch (err) {
      send('error', toScanFailure(err).toJSON());
    } finally {
      clearInterval(heartbeat);
      res.end();
    }
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD, files: 1, fields: 5 },
    fileFilter: (_req, file, cb) => {
      if (/^image\/(jpeg|png|webp|avif|gif|heic|heif|tiff|bmp)$/.test(file.mimetype)) cb(null, true);
      else cb(new ScanFailure('invalid_url', 'Please upload a JPEG, PNG or WebP image.'));
    },
  });

  app.post('/api/scan/image', limitScans, (req, res) => {
    upload.single('image')(req, res, async (err: unknown) => {
      if (err) {
        if (err instanceof ScanFailure) return sendError(res, err);
        const code = (err as { code?: string }).code;
        const failure = new ScanFailure('invalid_url', code === 'LIMIT_FILE_SIZE' ? 'Image is too large (max 10 MB).' : 'Upload failed.');
        if (code === 'LIMIT_FILE_SIZE') return void res.status(413).json(failure.toJSON());
        return sendError(res, failure);
      }
      const file = (req as Request & { file?: Express.Multer.File }).file;
      if (!file) return sendError(res, new ScanFailure('invalid_url', 'No image uploaded (field name "image").'));
      const t0 = Date.now();
      try {
        const spec = await scanUploadedImage(file.buffer, {
          title: typeof req.body?.title === 'string' ? req.body.title : undefined,
          preferredModel: sanitizeModel(req.body?.preferredModel),
        });
        log(`upload ok ${Math.round(file.size / 1024)}KB style=${spec.style} ${Date.now() - t0}ms`);
        res.json(spec);
      } catch (e) {
        sendError(res, toScanFailure(e));
      }
    });
  });

  app.get('/api/image', async (req, res) => {
    const raw = typeof req.query.url === 'string' ? req.query.url : '';
    const fail = (status: number, msg: string) => {
      res.status(status).setHeader('Cache-Control', 'no-store').json({ error: msg });
    };
    if (imageLimiter.check(clientIp(req))) return fail(429, 'Too many image requests');
    try {
      checkUrlShape(raw);
    } catch (e) {
      return fail(400, (e as Error).message);
    }
    const common = () => {
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Access-Control-Allow-Origin', '*');
    };
    const hit = imageCache.get(raw);
    if (hit) {
      common();
      res.setHeader('Content-Type', hit.type);
      res.setHeader('X-Cache', 'HIT');
      return void res.end(hit.body);
    }
    try {
      const r = await net.request(raw, { headers: browserHeaders(undefined, 'image'), timeoutMs: 12_000, maxBytes: MAX_PROXY_BYTES });
      if (r.status !== 200) return fail(502, `Upstream responded ${r.status}`);
      const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!type.startsWith('image/') || type.includes('svg')) return fail(415, 'Upstream is not a raster image');
      imageCache.set(raw, { type, body: r.body }, r.body.length);
      common();
      res.setHeader('Content-Type', type);
      res.setHeader('Content-Length', String(r.body.length));
      res.setHeader('X-Cache', 'MISS');
      res.end(r.body);
    } catch (e) {
      if (e instanceof UnsafeUrlError) return fail(400, e.message);
      if (e instanceof BodyTooLargeError) return fail(413, 'Image too large (max 10 MB)');
      if ((e as Error)?.name === 'TimeoutError') return fail(504, 'Upstream timed out');
      return fail(502, 'Could not fetch image');
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found', code: 'not_found' } satisfies ScanError);
  });

  const distDir = path.resolve(__dirname, '../dist');
  if ((opts.serveStatic ?? process.env.NODE_ENV === 'production') && existsSync(distDir)) {
    app.use(express.static(distDir, { index: false, maxAge: '1h', setHeaders: (res, p) => {
      if (/[/\\]assets[/\\]/.test(p)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } }));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  // JSON body parse errors etc.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number }).status;
    if (status === 400 || (err as { type?: string }).type === 'entity.parse.failed') {
      return sendError(res, new ScanFailure('invalid_url', 'Malformed request body.'));
    }
    sendError(res, toScanFailure(err));
  });

  return app;
}

export function startServer(port = Number(process.env.PORT) || 8787) {
  const app = createApp();
  const server = app.listen(port, () => console.log(`[scan] CaseView scanner listening on http://localhost:${port}`));
  const shutdown = () => {
    server.close();
    void closeBrowser().finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return server;
}

const isMain = (() => {
  try {
    return process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
  } catch {
    return false;
  }
})();
if (isMain) startServer();
