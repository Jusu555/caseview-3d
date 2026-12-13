import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createNet, type Net } from '../../server/lib/net';

const here = path.dirname(fileURLToPath(import.meta.url));

export function fixture(name: string): string {
  return readFileSync(path.join(here, '../fixtures', name), 'utf8');
}

export interface MockRoute {
  status?: number;
  body?: string | Buffer | Uint8Array;
  headers?: Record<string, string>;
}

export type RouteTable = Record<string, MockRoute | ((url: string, init?: RequestInit) => MockRoute)>;

/** A Net whose fetch is served from a route table (exact URL match, or prefix match with trailing '*'). */
export function mockNet(routes: RouteTable, opts: { lookup?: (h: string) => Promise<string[]> } = {}) {
  const calls: string[] = [];
  const fetchImpl = async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push(url);
    let route = routes[url];
    if (!route) {
      const key = Object.keys(routes).find((k) => k.endsWith('*') && url.startsWith(k.slice(0, -1)));
      route = key ? routes[key] : { status: 404, body: 'not found', headers: { 'content-type': 'text/plain' } };
    }
    const r = typeof route === 'function' ? route(url, init) : route;
    const body = r.body === undefined ? null : typeof r.body === 'string' ? r.body : new Uint8Array(r.body);
    return new Response(body as BodyInit | null, { status: r.status ?? 200, headers: r.headers ?? { 'content-type': 'text/html' } });
  };
  const net: Net = createNet({ fetchImpl, lookup: opts.lookup ?? (async () => ['93.184.216.34']) });
  return { net, calls };
}

export const svg = (inner: string, w = 600, h = 900, bg = '#ffffff') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${bg === 'none' ? '' : `<rect width="100%" height="100%" fill="${bg}"/>`}${inner}</svg>`);

/** Red rounded-rect "case" (280×584 ≈ phone aspect) with a white camera cut-out, on white. */
export async function redCasePng(cameraRight = false): Promise<Buffer> {
  const camX = cameraRight ? 305 : 185;
  return sharp(
    svg(`<rect x="160" y="150" width="280" height="584" rx="45" fill="#c62828"/><rect x="${camX}" y="175" width="110" height="110" rx="25" fill="#ffffff"/>`),
  )
    .png()
    .toBuffer();
}

/** Clear case: thin grey rim + lens-ring outline on white; interior shows the background. */
export async function clearCasePng(): Promise<Buffer> {
  return sharp(
    svg(
      `<rect x="160" y="150" width="280" height="584" rx="45" fill="#f7f8f9" stroke="#9aa0a6" stroke-width="6"/>` +
        `<rect x="185" y="175" width="110" height="110" rx="25" fill="none" stroke="#777" stroke-width="5"/>`,
    ),
  )
    .png()
    .toBuffer();
}

/** Transparent PNG: mostly see-through case (alpha 20) with an opaque rim. */
export async function transparentCasePng(): Promise<Buffer> {
  return sharp(
    svg(
      `<rect x="160" y="150" width="280" height="584" rx="45" fill="rgb(220,225,230)" fill-opacity="0.08" stroke="#30343a" stroke-width="10"/>`,
      600,
      900,
      'none',
    ),
  )
    .png()
    .toBuffer();
}

export async function stripedCasePng(): Promise<Buffer> {
  let stripes = '';
  const cols = ['#1e88e5', '#fdd835', '#43a047', '#8e24aa'];
  for (let i = 0; i < 20; i++) stripes += `<rect x="160" y="${150 + i * 30}" width="280" height="15" fill="${cols[i % 4]}"/>`;
  return sharp(
    svg(
      `<defs><clipPath id="c"><rect x="160" y="150" width="280" height="584" rx="45"/></clipPath></defs>` +
        `<g clip-path="url(#c)"><rect x="160" y="150" width="280" height="584" fill="#fff3e0"/>${stripes}</g>`,
    ),
  )
    .png()
    .toBuffer();
}

/** "Infographic": many small text-like blocks scattered over a busy layout. */
export async function infographicPng(): Promise<Buffer> {
  let blocks = '';
  for (let y = 40; y < 860; y += 28) for (let x = 30; x < 570; x += 46) blocks += `<rect x="${x}" y="${y}" width="${18 + ((x * y) % 17)}" height="8" fill="#333"/>`;
  return sharp(svg(blocks)).png().toBuffer();
}

export function decodeDataUrl(u: string): Buffer {
  const m = u.match(/^data:image\/png;base64,(.+)$/);
  if (!m) throw new Error('not a PNG data URL');
  return Buffer.from(m[1], 'base64');
}
