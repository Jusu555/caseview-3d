import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { analyseImage, decodeImage, scoreCandidate, segment, computePalette } from '../../server/analysis';
import { detectCaseHints } from '../../server/lib/models';
import { hexToRgb } from '../../server/analysis/raster';
import { PHONES } from '../../src/data/phones';
import { clearCasePng, decodeDataUrl, infographicPng, redCasePng, stripedCasePng, svg, transparentCasePng } from './helpers';

const phone = PHONES['iphone-18-pro'];
const noHints = detectCaseHints('Phone case');
const aspect = phone.heightMm / phone.widthMm;

describe('segmentation', () => {
  it('finds the red case bbox on white', async () => {
    const r = await decodeImage(await redCasePng(), 1400);
    const seg = segment(r);
    expect(seg.mode).toBe('color');
    expect(seg.bbox.x).toBeGreaterThanOrEqual(157);
    expect(seg.bbox.x).toBeLessThanOrEqual(163);
    expect(seg.bbox.y).toBeGreaterThanOrEqual(147);
    expect(seg.bbox.w).toBeGreaterThan(274);
    expect(seg.bbox.w).toBeLessThan(286);
    expect(seg.bbox.h).toBeGreaterThan(578);
    expect(seg.bbox.h).toBeLessThan(590);
    expect(seg.components).toBe(1);
    // Camera cut-out is inside the silhouette (holes filled) but see-through
    const cam = (230 * r.width + 240);
    expect(seg.mask[cam]).toBe(1);
    expect(seg.opacity[cam]).toBe(0);
    const body = (500 * r.width + 300);
    expect(seg.opacity[body]).toBe(255);
  });

  it('uses alpha for transparent cut-outs', async () => {
    const r = await decodeImage(await transparentCasePng(), 1400);
    expect(r.hasTransparency).toBe(true);
    const seg = segment(r);
    expect(seg.mode).toBe('alpha');
    expect(seg.bbox.w).toBeGreaterThan(280);
    expect(seg.bbox.w).toBeLessThan(296);
  });
});

describe('palette', () => {
  it('k-means in Lab finds the dominant colours', async () => {
    const buf = await sharp(svg('<rect width="600" height="450" fill="#1e88e5"/><rect y="450" width="600" height="300" fill="#fdd835"/><rect y="750" width="600" height="150" fill="#43a047"/>', 600, 900)).png().toBuffer();
    const r = await decodeImage(buf, 300);
    const pal = computePalette(r.data, r.width * r.height, () => true, 5);
    expect(pal[0].hex).toBe('#1e88e5');
    expect(pal[1].hex).toBe('#fdd835');
    expect(pal[2].hex).toBe('#43a047');
    expect(pal[0].fraction).toBeGreaterThan(0.45);
  });
});

describe('analyseImage', () => {
  it('red rounded rect on white -> solid, red palette, no texture', async () => {
    const a = await analyseImage(await redCasePng(), { phone, hints: noHints });
    expect(a.style).toBe('solid');
    const c = hexToRgb(a.palette[0]);
    expect(c.r).toBeGreaterThan(180);
    expect(c.g).toBeLessThan(70);
    expect(a.material.baseColor).toBe('#c62828');
    expect(a.material.opacity).toBe(1);
    expect(a.textureBack).toBeUndefined();
    expect(a.quality).toBeGreaterThan(0.8);
    expect(a.notes.some((n) => /Flipped/.test(n))).toBe(false);
  });

  it('flips when the camera is on the right', async () => {
    const a = await analyseImage(await redCasePng(true), { phone, hints: noHints, alwaysTexture: true });
    expect(a.notes.some((n) => /Flipped horizontally/.test(n))).toBe(true);
    // After flipping, the transparent camera hole must be top-LEFT in the texture
    const png = decodeDataUrl(a.textureBack!);
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const alphaAt = (fx: number, fy: number) => data[(Math.round(fy * info.height) * info.width + Math.round(fx * info.width)) * 4 + 3];
    expect(alphaAt(0.3, 0.13)).toBe(0); // camera hole, top-left
    expect(alphaAt(0.7, 0.13)).toBe(255); // opaque top-right
  });

  it('clear case (background shows through) -> clear', async () => {
    const a = await analyseImage(await clearCasePng(), { phone, hints: noHints });
    expect(a.style).toBe('clear');
    expect(a.stats.seeThrough).toBeGreaterThan(0.6);
    expect(a.material.opacity).toBeLessThan(0.4);
    expect(a.material.transmission).toBeGreaterThan(0.8);
  });

  it('mostly transparent PNG -> clear, with an opaque rim edge colour', async () => {
    const a = await analyseImage(await transparentCasePng(), { phone, hints: noHints });
    expect(a.style).toBe('clear');
    expect(a.material.edgeColor).toBeDefined();
    const e = hexToRgb(a.material.edgeColor!);
    expect(e.r).toBeLessThan(90);
  });

  it('striped artwork -> printed with rectified PNG texture at phone aspect', async () => {
    const a = await analyseImage(await stripedCasePng(), { phone, hints: noHints });
    expect(a.style).toBe('printed');
    expect(a.hasArtwork).toBe(true);
    expect(a.textureBack).toMatch(/^data:image\/png;base64,/);
    const meta = await sharp(decodeDataUrl(a.textureBack!)).metadata();
    expect(meta.height).toBe(1024);
    expect(meta.width).toBe(Math.round((1024 * phone.widthMm) / phone.heightMm));
    expect(meta.hasAlpha).toBe(true);
    expect(a.palette.length).toBeGreaterThanOrEqual(4);
  });

  it('uses keywords for material classes (leather, rugged, frosted)', async () => {
    const buf = await redCasePng();
    expect((await analyseImage(buf, { phone, hints: detectCaseHints('PU Leather case') })).style).toBe('leather');
    const rugged = await analyseImage(buf, { phone, hints: detectCaseHints('Rugged armor shockproof case') });
    expect(rugged.style).toBe('rugged');
    expect(rugged.features.wallThicknessMm).toBe(3);
    expect(rugged.features.cornerBumpers).toBe(true);
    expect((await analyseImage(buf, { phone, hints: detectCaseHints('Frosted translucent case') })).style).toBe('frosted');
  });

  it('straightens a tilted case', async () => {
    const buf = await sharp(svg('<g transform="rotate(12 300 450)"><rect x="160" y="150" width="280" height="584" rx="45" fill="#2e7d32"/></g>')).png().toBuffer();
    const a = await analyseImage(buf, { phone, hints: noHints });
    expect(a.notes.some((n) => /Straightened the case by 12°/.test(n))).toBe(true);
  });

  it('rotates a case lying sideways upright', async () => {
    const buf = await sharp(svg('<rect x="150" y="160" width="584" height="280" rx="45" fill="#1565c0"/>', 900, 600)).png().toBuffer();
    const a = await analyseImage(buf, { phone, hints: noHints, alwaysTexture: true });
    expect(a.notes.some((n) => /upright/.test(n))).toBe(true);
    const meta = await sharp(decodeDataUrl(a.textureBack!)).metadata();
    expect(meta.height).toBeGreaterThan(meta.width!);
  });
});

describe('candidate scoring', () => {
  it('prefers a clean product shot over an infographic', async () => {
    const good = await scoreCandidate(await redCasePng(), 1, aspect);
    const bad = await scoreCandidate(await infographicPng(), 0, aspect);
    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.reasons).toContain('plain white background');
  });
});
