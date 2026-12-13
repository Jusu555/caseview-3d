import type { PhoneSpec } from '../../shared/types';
import { backToWorld } from '../shared/geometry';
import type { CaseOutline } from './outline';

/**
 * Closed 2D polygons (world XY, mm, CCW) used for cut-outs through the back
 * plate, with fast containment / signed-distance queries.
 */
export interface HolePoly {
  /** Flat x,y pairs, CCW, no duplicated end point. */
  pts: Float64Array;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function makeHole(points: { x: number; y: number }[]): HolePoly {
  // Drop near-duplicate points and ensure CCW.
  const clean: { x: number; y: number }[] = [];
  for (const p of points) {
    const q = clean[clean.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-4) clean.push(p);
  }
  if (clean.length > 2) {
    const a = clean[0];
    const b = clean[clean.length - 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-4) clean.pop();
  }
  let area = 0;
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    area += a.x * b.y - b.x * a.y;
  }
  if (area < 0) clean.reverse();
  const pts = new Float64Array(clean.length * 2);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  clean.forEach((p, i) => {
    pts[i * 2] = p.x;
    pts[i * 2 + 1] = p.y;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  });
  return { pts, minX, maxX, minY, maxY };
}

export function holeCount(h: HolePoly) {
  return h.pts.length / 2;
}

export function holeContains(h: HolePoly, x: number, y: number): boolean {
  if (x < h.minX || x > h.maxX || y < h.minY || y > h.maxY) return false;
  const p = h.pts;
  const n = p.length / 2;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2];
    const yi = p[i * 2 + 1];
    const xj = p[j * 2];
    const yj = p[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function holeSdf(h: HolePoly, x: number, y: number): number {
  const p = h.pts;
  const n = p.length / 2;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = p[i * 2];
    const ay = p[i * 2 + 1];
    const ex = p[j * 2] - ax;
    const ey = p[j * 2 + 1] - ay;
    const wx = x - ax;
    const wy = y - ay;
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
    const dx = wx - ex * t;
    const dy = wy - ey * t;
    best = Math.min(best, dx * dx + dy * dy);
  }
  const d = Math.sqrt(best);
  return holeContains(h, x, y) ? -d : d;
}

/** Rounded rectangle polygon (circular corners), CCW, ~`step` mm spacing. */
export function roundedRectPoints(cx: number, cy: number, w: number, h: number, r: number, step = 0.4) {
  const hw = w / 2;
  const hh = h / 2;
  const rr = Math.max(0.01, Math.min(r, hw, hh));
  const pts: { x: number; y: number }[] = [];
  const arcN = Math.max(6, Math.ceil(((Math.PI / 2) * rr) / step));
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) pts.push({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n });
  };
  const arc = (ax: number, ay: number, a0: number) => {
    for (let i = 0; i < arcN; i++) {
      const a = a0 + ((Math.PI / 2) * i) / arcN;
      pts.push({ x: ax + Math.cos(a) * rr, y: ay + Math.sin(a) * rr });
    }
  };
  // start bottom-right, go up the right side (CCW)
  line(cx + hw, cy - hh + rr, cx + hw, cy + hh - rr);
  arc(cx + hw - rr, cy + hh - rr, 0);
  line(cx + hw - rr, cy + hh, cx - hw + rr, cy + hh);
  arc(cx - hw + rr, cy + hh - rr, Math.PI / 2);
  line(cx - hw, cy + hh - rr, cx - hw, cy - hh + rr);
  arc(cx - hw + rr, cy - hh + rr, Math.PI);
  line(cx - hw + rr, cy - hh, cx + hw - rr, cy - hh);
  arc(cx + hw - rr, cy - hh + rr, Math.PI * 1.5);
  return pts;
}

/** Edge radius actually used by the phone body (mirrors phone/layout.ts). */
export function bodyEdgeRadius(spec: PhoneSpec) {
  const slab = spec.foldable ? spec.foldable.openDepthMm : spec.depthMm;
  return Math.min(spec.edgeRadiusMm, slab * 0.42);
}

/** Inset of the phone's camera plateau side walls from the outline (mirrors phone/layout.ts). */
export function moduleInset(spec: PhoneSpec) {
  return Math.max(0.5, bodyEdgeRadius(spec) * 0.5);
}

/**
 * Camera cut-out through the back plate = the phone's raised camera module
 * grown by `clr` mm. For a top-following plateau (iPhone 18 Pro / Pro Max) the
 * hole runs edge-to-edge and up to the top so the case walls wrap around it.
 */
export function cameraHole(spec: PhoneSpec, outline: CaseOutline, clr: number): HolePoly {
  const cam = spec.camera;
  const H = spec.heightMm;
  const W = spec.widthMm;
  const mi = moduleInset(spec);
  if (cam.kind === 'plateau-full') {
    const cr = cam.cornerRadius + clr;
    const inset = Math.max(0.05, mi - clr);
    if (cam.y <= 4.5) {
      const yBottom = H / 2 - (cam.y + cam.height) - clr;
      const ycut = yBottom + cr;
      const xr = W / 2 - inset;
      const xl = -xr;
      const pts: { x: number; y: number }[] = [];
      // Right side → top → left side along the inset outline (u from 7 → 8 → 4).
      const p = { x: 0, y: 0 };
      const u0 = outline.uOnStraight(7, ycut) ?? 7;
      const u1 = 8 + (outline.uOnStraight(3, ycut) ?? 4) ;
      const n = 420;
      for (let i = 0; i <= n; i++) {
        const u = u0 + ((u1 - u0) * i) / n;
        outline.point(u, -inset, p);
        pts.push({ x: p.x, y: p.y });
      }
      const arc = (cx: number, cy: number, a0: number, a1: number) => {
        const m = 24;
        for (let i = 1; i <= m; i++) {
          const a = a0 + ((a1 - a0) * i) / m;
          pts.push({ x: cx + Math.cos(a) * cr, y: cy + Math.sin(a) * cr });
        }
      };
      arc(xl + cr, ycut, Math.PI, Math.PI * 1.5);
      const steps = Math.max(2, Math.ceil((xr - xl - 2 * cr) / 0.5));
      for (let i = 1; i < steps; i++) pts.push({ x: xl + cr + ((xr - xl - 2 * cr) * i) / steps, y: yBottom });
      arc(xr - cr, ycut, Math.PI * 1.5, Math.PI * 2);
      return makeHole(pts);
    }
    // Floating full-width bar (iPhone Air): stadium spanning the inner width.
    const cy = H / 2 - cam.y - cam.height / 2;
    const hw = W / 2 - inset;
    return makeHole(roundedRectPoints(0, cy, hw * 2, cam.height + 2 * clr, cr));
  }
  const c = backToWorld(spec, { x: cam.x + cam.width / 2, y: cam.y + cam.height / 2 });
  return makeHole(roundedRectPoints(c.x, c.y, cam.width + 2 * clr, cam.height + 2 * clr, cam.cornerRadius + clr));
}
