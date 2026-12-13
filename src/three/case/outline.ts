import type { PhoneSpec } from '../../shared/types';
import { phoneCornerRadii } from '../shared/outline';

/**
 * Analytic, continuously-parametrised version of continuousRoundedRect() /
 * phoneOutline() (same superellipse corners, same offset rule) so the case can
 * evaluate the phone outline at ANY offset `d` and any parameter `u`.
 *
 *  u ∈ [0, 8): 8 segments, CCW from the top-right corner:
 *    0 corner TR, 1 top straight, 2 corner TL, 3 left straight (-X),
 *    4 corner BL, 5 bottom straight, 6 corner BR, 7 right straight (+X).
 *  Corners are parametrised by the superellipse angle, straights linearly.
 *
 * point(u, 0) lies exactly on continuousRoundedRect(W, H, R, 0).
 */

const N_EXP = 2.6;
const K_EXT = 1.18;
const TABLE = 256;

export interface XY {
  x: number;
  y: number;
}

export class CaseOutline {
  readonly W: number;
  readonly H: number;
  /** Corner radii, order: TR, TL, BL, BR (matches segments 0,2,4,6). */
  readonly radii: [number, number, number, number];
  readonly perimeter: number;
  private segStart: number[] = [];
  private segLen: number[] = [];
  private tables: Float64Array[] = [];
  private poly: Float64Array;

  constructor(W: number, H: number, radii: [number, number, number, number]) {
    this.W = W;
    this.H = H;
    this.radii = radii;
    let acc = 0;
    const p = { x: 0, y: 0 };
    for (let k = 0; k < 8; k++) {
      const t = new Float64Array(TABLE + 1);
      let px = 0;
      let py = 0;
      for (let i = 0; i <= TABLE; i++) {
        this.point(k + i / TABLE - (i === TABLE ? 1e-9 : 0), 0, p);
        if (i > 0) t[i] = t[i - 1] + Math.hypot(p.x - px, p.y - py);
        px = p.x;
        py = p.y;
      }
      this.tables.push(t);
      this.segStart.push(acc);
      this.segLen.push(t[TABLE]);
      acc += t[TABLE];
    }
    this.perimeter = acc;
    // Dense polygon (d = 0) for signed-distance queries.
    const pts: number[] = [];
    for (let k = 0; k < 8; k++) {
      const n = k % 2 === 0 ? 48 : Math.max(2, Math.ceil(this.segLen[k] / 2));
      for (let i = 0; i < n; i++) {
        this.point(k + i / n, 0, p);
        pts.push(p.x, p.y);
      }
    }
    this.poly = new Float64Array(pts);
  }

  static forPhone(spec: PhoneSpec): CaseOutline {
    const r = phoneCornerRadii(spec);
    return new CaseOutline(spec.widthMm, spec.heightMm, [r.tr, r.tl, r.bl, r.br]);
  }

  private kk(c: number, d: number) {
    const w = this.W / 2 + d;
    const h = this.H / 2 + d;
    const r = Math.max(0.01, Math.min(this.radii[c] + d, w, h));
    return Math.min(r * K_EXT, w, h);
  }

  /** Point of the outline grown by `d` mm at parameter u. */
  point(u: number, d: number, out: XY = { x: 0, y: 0 }): XY {
    let uu = u % 8;
    if (uu < 0) uu += 8;
    let k = Math.floor(uu);
    if (k > 7) k = 7;
    const f = uu - k;
    const w = this.W / 2 + d;
    const h = this.H / 2 + d;
    if (k % 2 === 0) {
      const c = k / 2;
      const kk = this.kk(c, d);
      const sx = c === 0 || c === 3 ? 1 : -1;
      const sy = c === 0 || c === 1 ? 1 : -1;
      const cx = sx * (w - kk);
      const cy = sy * (h - kk);
      const t = (c + f) * (Math.PI / 2);
      const cs = Math.cos(t);
      const sn = Math.sin(t);
      out.x = cx + Math.sign(cs) * Math.pow(Math.abs(cs), 2 / N_EXP) * kk;
      out.y = cy + Math.sign(sn) * Math.pow(Math.abs(sn), 2 / N_EXP) * kk;
      return out;
    }
    let ax: number, ay: number, bx: number, by: number;
    if (k === 1) {
      ax = w - this.kk(0, d);
      ay = h;
      bx = -w + this.kk(1, d);
      by = h;
    } else if (k === 3) {
      ax = -w;
      ay = h - this.kk(1, d);
      bx = -w;
      by = -h + this.kk(2, d);
    } else if (k === 5) {
      ax = -w + this.kk(2, d);
      ay = -h;
      bx = w - this.kk(3, d);
      by = -h;
    } else {
      ax = w;
      ay = -h + this.kk(3, d);
      bx = w;
      by = h - this.kk(0, d);
    }
    out.x = ax + (bx - ax) * f;
    out.y = ay + (by - ay) * f;
    return out;
  }

  /** Arc length (mm, on the d = 0 outline) at parameter u. */
  sAt(u: number): number {
    let uu = u % 8;
    if (uu < 0) uu += 8;
    const k = Math.min(7, Math.floor(uu));
    const f = (uu - k) * TABLE;
    const i = Math.min(TABLE - 1, Math.floor(f));
    const t = this.tables[k];
    return this.segStart[k] + t[i] + (t[i + 1] - t[i]) * (f - i);
  }

  /** Parameter u for a given arc length (inverse of sAt). */
  uAt(s: number): number {
    let ss = s % this.perimeter;
    if (ss < 0) ss += this.perimeter;
    let k = 7;
    for (let j = 0; j < 8; j++) {
      if (ss < this.segStart[j] + this.segLen[j]) {
        k = j;
        break;
      }
    }
    const t = this.tables[k];
    const local = ss - this.segStart[k];
    let lo = 0;
    let hi = TABLE;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (t[m] <= local) lo = m;
      else hi = m;
    }
    const span = t[hi] - t[lo] || 1;
    return k + (lo + (local - t[lo]) / span) / TABLE;
  }

  segLength(k: number) {
    return this.segLen[k];
  }

  /**
   * Coordinate along a straight segment (x for top/bottom, y for left/right)
   * → u. Returns null when outside the straight part.
   */
  uOnStraight(k: 1 | 3 | 5 | 7, coord: number): number | null {
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 0 };
    this.point(k, 0, a);
    this.point(k + 0.999999, 0, b);
    const ca = k === 1 || k === 5 ? a.x : a.y;
    const cb = k === 1 || k === 5 ? b.x : b.y;
    const f = (coord - ca) / (cb - ca);
    if (f < 0 || f > 1) return null;
    return k + f;
  }

  /** Like uOnStraight but clamped to the straight part. */
  uOnStraightClamped(k: 1 | 3 | 5 | 7, coord: number): number {
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 0 };
    this.point(k, 0, a);
    this.point(k + 0.999999, 0, b);
    const ca = k === 1 || k === 5 ? a.x : a.y;
    const cb = k === 1 || k === 5 ? b.x : b.y;
    const f = Math.max(0, Math.min(0.999999, (coord - ca) / (cb - ca)));
    return k + f;
  }

  /** Signed distance to the d = 0 outline (negative inside). */
  sdf(x: number, y: number): number {
    const p = this.poly;
    const n = p.length / 2;
    let best = Infinity;
    let sign = 1;
    for (let i = 0; i < n; i++) {
      const ax = p[i * 2];
      const ay = p[i * 2 + 1];
      const j = (i + 1) % n;
      const bx = p[j * 2];
      const by = p[j * 2 + 1];
      const ex = bx - ax;
      const ey = by - ay;
      const wx = x - ax;
      const wy = y - ay;
      const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
      const dx = wx - ex * t;
      const dy = wy - ey * t;
      const dd = dx * dx + dy * dy;
      if (dd < best) {
        best = dd;
        // CCW polygon: point on the right of the edge = outside.
        sign = ex * wy - ey * wx < 0 ? 1 : -1;
      }
    }
    return Math.sqrt(best) * sign;
  }
}
