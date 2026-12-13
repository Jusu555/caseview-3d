/** Dominant colour palette via k-means in CIE Lab (deterministic k-means++ seeding). */
import { deltaE, rgbToLab, rng, toHex, type RGB } from './raster';

export interface PaletteEntry {
  hex: string;
  rgb: RGB;
  lab: [number, number, number];
  fraction: number;
}

/**
 * @param data RGBA pixels
 * @param weight per-pixel inclusion test (index -> include?)
 */
export function computePalette(
  data: Uint8Array,
  count: number,
  include: (i: number) => boolean,
  k = 5,
  maxSamples = 6000,
): PaletteEntry[] {
  const idx: number[] = [];
  for (let i = 0; i < count; i++) if (include(i)) idx.push(i);
  if (!idx.length) return [];
  const step = Math.max(1, Math.floor(idx.length / maxSamples));
  const samples: Array<{ lab: [number, number, number]; rgb: RGB }> = [];
  for (let j = 0; j < idx.length; j += step) {
    const i = idx[j];
    const rgb = { r: data[i * 4], g: data[i * 4 + 1], b: data[i * 4 + 2] };
    samples.push({ lab: rgbToLab(rgb.r, rgb.g, rgb.b), rgb });
  }
  const kk = Math.min(k, samples.length);
  const rand = rng(1234);
  // k-means++ init
  const centers: Array<[number, number, number]> = [samples[Math.floor(rand() * samples.length)].lab];
  const d2 = new Float64Array(samples.length).fill(Infinity);
  while (centers.length < kk) {
    let sum = 0;
    const c = centers[centers.length - 1];
    for (let s = 0; s < samples.length; s++) {
      const d = deltaE(samples[s].lab, c) ** 2;
      if (d < d2[s]) d2[s] = d;
      sum += d2[s];
    }
    if (sum === 0) break;
    let target = rand() * sum;
    let pick = 0;
    for (; pick < samples.length - 1; pick++) {
      target -= d2[pick];
      if (target <= 0) break;
    }
    centers.push([...samples[pick].lab]);
  }
  const assign = new Int32Array(samples.length);
  for (let iter = 0; iter < 12; iter++) {
    let moved = 0;
    for (let s = 0; s < samples.length; s++) {
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = deltaE(samples[s].lab, centers[c]);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      if (assign[s] !== best) moved++;
      assign[s] = best;
    }
    const acc = centers.map(() => [0, 0, 0, 0]);
    for (let s = 0; s < samples.length; s++) {
      const a = acc[assign[s]];
      a[0] += samples[s].lab[0];
      a[1] += samples[s].lab[1];
      a[2] += samples[s].lab[2];
      a[3]++;
    }
    acc.forEach((a, c) => {
      if (a[3]) centers[c] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]];
    });
    if (iter > 0 && moved === 0) break;
  }
  // Mean RGB per cluster (avoids Lab->RGB round trip)
  const groups = centers.map((lab) => ({ lab, r: 0, g: 0, b: 0, n: 0 }));
  for (let s = 0; s < samples.length; s++) {
    const g = groups[assign[s]];
    g.r += samples[s].rgb.r;
    g.g += samples[s].rgb.g;
    g.b += samples[s].rgb.b;
    g.n++;
  }
  let entries = groups
    .filter((g) => g.n > 0)
    .map((g) => {
      const rgb = { r: g.r / g.n, g: g.g / g.n, b: g.b / g.n };
      return { hex: toHex(rgb), rgb, lab: g.lab, fraction: g.n / samples.length };
    })
    .sort((a, b) => b.fraction - a.fraction);
  // Merge near-duplicates
  const merged: PaletteEntry[] = [];
  for (const e of entries) {
    const dup = merged.find((m) => deltaE(m.lab, e.lab) < 9);
    if (dup) dup.fraction += e.fraction;
    else merged.push({ ...e });
  }
  entries = merged.sort((a, b) => b.fraction - a.fraction);
  return entries.slice(0, k);
}
