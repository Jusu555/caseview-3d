import * as THREE from 'three';
import type { CaseFeatures, CaseStyle, PhoneSpec } from '../../shared/types';
import { fromTopToY } from '../shared/geometry';
import { MeshBuilder, smoothBox, smoothstep } from './builder';
import { holeContains, type HolePoly } from './holes';
import type { CaseOutline } from './outline';
import type { ProfilePaths } from './profile';

/**
 * Case shell generator: sweeps the (d, z) profile around the phone outline on a
 * fixed-topology grid (rings × rows). Cut-outs are made by
 *  - side holes: two "split rows" per ring that open up into a stadium-shaped
 *    hole (buttons, port, speakers) with stitched hole walls;
 *  - bottom cut: the start of the profile is trimmed where it enters the
 *    camera hole (plateau wraps) or below a z threshold (Duo front piece);
 *  - top cut: the end of the profile is trimmed above a z threshold or beyond
 *    a d limit (Duo back piece, hinge side).
 * A flat back plate ("cap") with the camera hole closes the back.
 */

export interface SideCut {
  seg: 1 | 3 | 5 | 7;
  c0: number;
  c1: number;
  zc: number;
  hz: number;
}

export interface Bump {
  seg: 1 | 3 | 5 | 7;
  c0: number;
  c1: number;
  zc: number;
  zh: number;
  amp: number;
  edgeS: number;
  edgeZ: number;
}

export interface RibZone {
  seg: 3 | 7;
  c0: number;
  c1: number;
  zc: number;
  zh: number;
}

export interface PieceOptions {
  prof: ProfilePaths;
  outline: CaseOutline;
  /** z below which the XY camera hole applies. */
  zMid: number;
  hole?: HolePoly;
  zMinCut?: number;
  zTopCut?: number;
  hinge?: { where: 'top' | 'bottom'; dMin: number; dMax: number };
  cap: boolean;
  zcDefault: number;
  sideCuts: SideCut[];
  bumpsOuter: Bump[];
  bumpsInner: Bump[];
  cushion: number;
  ribs: RibZone[];
  ribAmp: number;
  ribPeriod: number;
  /** Phone width/height for back-view UVs. */
  W: number;
  H: number;
}

export interface PieceResult {
  rim: MeshBuilder;
  back: MeshBuilder;
  /** Outer back face only, back-view UVs (for artwork decals). */
  decal: MeshBuilder | null;
  /** Pieces of the cap (2D contours, world XY) for parts placement. */
  capContours: THREE.Vector2[][];
}

interface Ctx {
  u: number;
  k: number;
  f: number;
  x0: number;
  y0: number;
  coord: number;
  s: number;
}

interface Ring {
  ctx: Ctx;
  ws: number[];
  outerRow: boolean[];
  hz: number;
  topCut: boolean;
  botCut: boolean;
  start: { x: number; y: number };
}

const NA = 13;
const NB1 = 15;
const NB2 = 16;
const NC = 14;
const NROWS = NA + NB1 + NB2 + NC;
const G_A = NA - 1;
const G_T = NA + NB1 - 1;
const G_O = NA + NB1 + NB2 - 1;

export function buildPiece(o: PieceOptions): PieceResult {
  const { prof, outline } = o;
  const LI = prof.inner.total;
  const LO = prof.outer.total;
  const pt = { x: 0, y: 0 };
  const pd = { d: 0, z: 0 };

  const ctxAt = (u: number): Ctx => {
    let uu = u % 8;
    if (uu < 0) uu += 8;
    const k = Math.min(7, Math.floor(uu));
    const f = uu - k;
    outline.point(uu, 0, pt);
    const coord = k === 1 || k === 5 ? pt.x : k === 3 || k === 7 ? pt.y : NaN;
    return { u: uu, k, f, x0: pt.x, y0: pt.y, coord, s: 0 };
  };

  const bumpVal = (c: Ctx, z: number, list: Bump[]) => {
    let v = 0;
    for (const b of list) {
      if (b.seg !== c.k) continue;
      v += b.amp * smoothBox(c.coord, b.c0, b.c1, b.edgeS) * smoothBox(z, b.zc - b.zh, b.zc + b.zh, b.edgeZ);
    }
    return v;
  };

  const zMidSlab = (prof.cfg.zb + prof.cfg.zf) / 2;
  const halfSlab = (prof.cfg.zf - prof.cfg.zb) / 2;
  const outerMod = (c: Ctx, z: number) => {
    let v = bumpVal(c, z, o.bumpsOuter);
    if (o.cushion > 0 && c.k % 2 === 0) {
      const a = Math.sin(Math.PI * c.f);
      const q = (z - zMidSlab) / (halfSlab + 0.6);
      const zz = Math.max(0, 1 - q * q);
      v += o.cushion * a * a * Math.pow(zz, 1.3);
    }
    if (o.ribs.length && o.ribAmp > 0) {
      for (const r of o.ribs) {
        if (r.seg !== c.k) continue;
        const env = smoothBox(c.coord, r.c0 + 1.5, r.c1 - 1.5, 1.5);
        if (env <= 0) continue;
        const ph = Math.cos((2 * Math.PI * (c.coord - r.c0)) / o.ribPeriod);
        const ridge = Math.pow(0.5 + 0.5 * ph, 2);
        v += o.ribAmp * env * ridge * smoothBox(z, r.zc - r.zh, r.zc + r.zh, 0.6);
      }
    }
    return v;
  };
  const innerMod = (c: Ctx, z: number) => bumpVal(c, z, o.bumpsInner);

  const dMaxAt = (c: Ctx) => {
    if (!o.hinge) return Infinity;
    // hf = 1 along the hinge (-X) side: walls are trimmed down to dMin there so the
    // halves can rotate; everywhere else the full wall (up to dMax) is kept.
    const hf = 1 - smoothstep(-o.W / 2 + 0.5, -o.W / 2 + 3.2, c.x0);
    return o.hinge.dMax + (o.hinge.dMin - o.hinge.dMax) * hf;
  };

  /** World position of a profile sample. */
  const P = (c: Ctx, outer: boolean, w: number, out: THREE.Vector3) => {
    (outer ? prof.outer : prof.inner).eval(w, pd);
    const d = pd.d + (outer ? outerMod(c, pd.z) : innerMod(c, pd.z));
    outline.point(c.u, d, pt);
    out.set(pt.x, pt.y, pd.z);
    return d;
  };

  const tmpV = new THREE.Vector3();
  const removedBottom = (c: Ctx, outer: boolean, w: number, dMax: number) => {
    const d = P(c, outer, w, tmpV);
    const z = tmpV.z;
    if (o.zMinCut !== undefined && z < o.zMinCut) return true;
    if (o.hinge && o.hinge.where === 'bottom' && d > dMax) return true;
    if (o.hole && z < o.zMid && holeContains(o.hole, tmpV.x, tmpV.y)) return true;
    return false;
  };
  const removedTop = (c: Ctx, outer: boolean, w: number, dMax: number) => {
    const d = P(c, outer, w, tmpV);
    if (o.zTopCut !== undefined && tmpV.z > o.zTopCut) return true;
    if (o.hinge && o.hinge.where === 'top' && d > dMax) return true;
    return false;
  };
  const prefixEnd = (L: number, rem: (w: number) => boolean) => {
    if (!rem(0)) return 0;
    if (rem(L)) return L;
    let lo = 0;
    let hi = L;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (rem(m)) lo = m;
      else hi = m;
    }
    return hi;
  };
  const suffixStart = (L: number, rem: (w: number) => boolean) => {
    if (!rem(L)) return L;
    if (rem(0)) return 0;
    let lo = 0;
    let hi = L;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (rem(m)) hi = m;
      else lo = m;
    }
    return lo;
  };

  const bandAt = (c: Ctx) => {
    let hz = 0;
    let zc = o.zcDefault;
    for (const s of o.sideCuts) {
      if (s.seg !== c.k) continue;
      const a = Math.min(s.c0, s.c1);
      const b = Math.max(s.c0, s.c1);
      if (c.coord <= a || c.coord >= b) continue;
      const hl = (b - a) / 2;
      const dist = Math.abs(c.coord - (a + b) / 2);
      const r = Math.min(s.hz, hl);
      let h = s.hz;
      if (dist > hl - r) {
        const q = (dist - (hl - r)) / r;
        h = (s.hz * Math.sqrt(Math.max(0, 1 - q * q)));
      }
      if (h > hz) {
        hz = h;
        zc = s.zc;
      }
    }
    return { hz, zc };
  };

  const ringAt = (u: number): Ring => {
    const c = ctxAt(u);
    c.s = outline.sAt(c.u);
    const dMax = dMaxAt(c);
    const i0 = prefixEnd(LI, (w) => removedBottom(c, false, w, dMax));
    let i1 = suffixStart(LI, (w) => removedTop(c, false, w, dMax));
    if (i1 < i0) i1 = i0;
    const o0 = prefixEnd(LO, (w) => removedTop(c, true, w, dMax));
    let o1 = suffixStart(LO, (w) => removedBottom(c, true, w, dMax));
    if (o1 < o0) o1 = o0;
    const { hz, zc } = bandAt(c);
    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
    const a1 = clamp(prof.inner.findZ(zc - hz, 1), i0, i1);
    const a2 = clamp(prof.inner.findZ(zc + hz, 1), a1, i1);
    const a3 = clamp(prof.outer.findZ(zc + hz, -1), o0, o1);
    const a4 = clamp(prof.outer.findZ(zc - hz, -1), a3, o1);
    const ws: number[] = [];
    const outerRow: boolean[] = [];
    const block = (lo: number, hi: number, n: number, outer: boolean) => {
      for (let i = 0; i < n; i++) {
        ws.push(lo + ((hi - lo) * i) / (n - 1));
        outerRow.push(outer);
      }
    };
    block(i0, a1, NA, false);
    block(a2, i1, NB1, false);
    block(o0, a3, NB2, true);
    block(a4, o1, NC, true);
    P(c, false, i0, tmpV);
    return {
      ctx: c,
      ws,
      outerRow,
      hz,
      topCut: i1 < LI - 1e-5 || o0 > 1e-5,
      botCut: i0 > 1e-5 || o1 < LO - 1e-5,
      start: { x: tmpV.x, y: tmpV.y },
    };
  };

  // ---------------------------------------------------------------- u samples
  const us: number[] = [];
  for (let k = 0; k < 8; k++) {
    const n = k % 2 === 0 ? 34 : Math.max(2, Math.ceil(outline.segLength(k) / 2.0));
    for (let i = 0; i < n; i++) us.push(k + i / n);
  }
  const addRange = (seg: 1 | 3 | 5 | 7, c0: number, c1: number, n: number, cosine: boolean) => {
    const ua = outline.uOnStraightClamped(seg, c0);
    const ub = outline.uOnStraightClamped(seg, c1);
    const lo = Math.min(ua, ub);
    const hi = Math.max(ua, ub);
    for (let i = 0; i <= n; i++) {
      const t = cosine ? 0.5 - 0.5 * Math.cos((Math.PI * i) / n) : i / n;
      us.push(lo + (hi - lo) * t);
    }
  };
  for (const s of o.sideCuts) {
    addRange(s.seg, s.c0, s.c1, 26, true);
    const sg = Math.sign(s.c1 - s.c0) || 1;
    addRange(s.seg, s.c0 - sg * 1.2, s.c0, 3, false);
    addRange(s.seg, s.c1, s.c1 + sg * 1.2, 3, false);
  }
  for (const b of [...o.bumpsOuter, ...o.bumpsInner]) {
    const lo = Math.min(b.c0, b.c1);
    const hi = Math.max(b.c0, b.c1);
    addRange(b.seg, lo - b.edgeS - 0.1, lo + 0.2, Math.ceil((b.edgeS + 0.3) / 0.33), false);
    addRange(b.seg, hi - 0.2, hi + b.edgeS + 0.1, Math.ceil((b.edgeS + 0.3) / 0.33), false);
    addRange(b.seg, lo, hi, Math.ceil((hi - lo) / 1.0), false);
  }
  for (const r of o.ribs) addRange(r.seg, r.c0, r.c1, Math.ceil(Math.abs(r.c1 - r.c0) / (o.ribPeriod / 6)), false);

  const norm = (u: number) => ((u % 8) + 8) % 8;
  let sorted = us.map(norm).sort((a, b) => a - b);
  const dedupe = (arr: number[]) => {
    const out: number[] = [];
    for (const u of arr) if (!out.length || u - out[out.length - 1] > 2e-5) out.push(u);
    if (out.length > 1 && 8 - out[out.length - 1] + out[0] < 2e-5) out.pop();
    return out;
  };
  sorted = dedupe(sorted);
  let rings = sorted.map(ringAt);

  // Adaptive refinement where the trims change quickly (camera hole crossings, hinge).
  for (let pass = 0; pass < 4; pass++) {
    const extra: number[] = [];
    for (let j = 0; j < rings.length; j++) {
      const a = rings[j];
      const b = rings[(j + 1) % rings.length];
      const ua = a.ctx.u;
      let ub = b.ctx.u;
      if (ub < ua) ub += 8;
      if (ub - ua < 1e-4) continue;
      const dw = Math.max(
        Math.abs(a.ws[0] - b.ws[0]),
        Math.abs(a.ws[NROWS - 1] - b.ws[NROWS - 1]),
        Math.abs(a.ws[G_T] - b.ws[G_T]),
        Math.abs(a.ws[G_T + 1] - b.ws[G_T + 1]),
      );
      if (a.botCut !== b.botCut || a.topCut !== b.topCut || dw > 0.8) extra.push((ua + ub) / 2);
    }
    if (!extra.length) break;
    sorted = dedupe([...sorted, ...extra.map(norm)].sort((a, b) => a - b));
    const byU = new Map(rings.map((r) => [r.ctx.u, r] as const));
    rings = sorted.map((u) => byU.get(u) ?? ringAt(u));
  }

  const M = rings.length;
  const rim = new MeshBuilder();
  const back = new MeshBuilder();

  // ---------------------------------------------------------------- rim grid
  const dU = 1e-4;
  const dW = 2e-3;
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  const pe = new THREE.Vector3();
  const tu = new THREE.Vector3();
  const tw = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const base = rim.vertexCount;
  for (let j = 0; j < M; j++) {
    const r = rings[j];
    const c = r.ctx;
    const cm = ctxAt(c.u - dU);
    const cp = ctxAt(c.u + dU);
    for (let row = 0; row < NROWS; row++) {
      const outer = r.outerRow[row];
      const w = r.ws[row];
      const L = outer ? LO : LI;
      P(c, outer, w, pa);
      P(cm, outer, w, pb);
      P(cp, outer, w, pc);
      tu.subVectors(pc, pb);
      const w0 = Math.max(0, w - dW);
      const w1 = Math.min(L, w + dW);
      P(c, outer, w0, pb);
      P(c, outer, w1, pe);
      tw.subVectors(pe, pb);
      nrm.crossVectors(tw, tu).normalize();
      rim.v(pa.x, pa.y, pa.z, nrm.x, nrm.y, nrm.z, c.s, outer ? LI + w : w);
    }
  }
  const vid = (j: number, row: number) => base + (j % M) * NROWS + row;
  for (let j = 0; j < M; j++) {
    for (let row = 0; row < NROWS - 1; row++) {
      if (row === G_A || row === G_T || row === G_O) continue;
      const A = vid(j, row);
      const B = vid(j + 1, row);
      const C = vid(j + 1, row + 1);
      const D = vid(j, row + 1);
      rim.tri(A, D, C);
      rim.tri(A, C, B);
    }
  }

  // ---------------------------------------------------------------- strips
  const addStrip = (rowFrom: number, rowTo: number, ok: (j: number) => boolean, target: MeshBuilder) => {
    const flags = rings.map((_, j) => ok(j));
    const all = flags.every(Boolean);
    if (!flags.some(Boolean)) return;
    // collect runs of consecutive spans
    const runs: [number, number][] = [];
    if (all) runs.push([0, M]);
    else {
      let j0 = flags.findIndex((f, j) => f && !flags[(j - 1 + M) % M]);
      const startAt = j0;
      let guard = 0;
      do {
        let len = 0;
        while (flags[(j0 + len) % M] && len < M) len++;
        runs.push([j0, len]);
        let k = j0 + len;
        while (!flags[k % M]) k++;
        j0 = k % M;
        guard++;
      } while (j0 !== startAt && guard < M);
    }
    const p = new THREE.Vector3();
    for (const [j0, len] of runs) {
      const vStart = target.vertexCount;
      const iStart = target.idx.length;
      for (let q = 0; q <= len; q++) {
        const r = rings[(j0 + q) % M];
        P(r.ctx, r.outerRow[rowFrom], r.ws[rowFrom], p);
        target.v(p.x, p.y, p.z, 0, 0, 0, r.ctx.s, 0);
        P(r.ctx, r.outerRow[rowTo], r.ws[rowTo], p);
        target.v(p.x, p.y, p.z, 0, 0, 0, r.ctx.s, 1);
      }
      for (let q = 0; q < len; q++) {
        const A = vStart + q * 2;
        const D = A + 1;
        const B = A + 2;
        const C = A + 3;
        target.tri(A, D, C);
        target.tri(A, C, B);
      }
      target.smoothNormals(vStart, iStart);
    }
  };
  const nextOf = (j: number) => rings[(j + 1) % M];
  const holeSpan = (j: number) => rings[j].hz > 1e-6 || nextOf(j).hz > 1e-6;
  addStrip(G_A, G_O + 1, holeSpan, rim); // lower hole wall
  addStrip(G_O, G_A + 1, holeSpan, rim); // upper hole wall
  addStrip(G_T, G_T + 1, (j) => rings[j].topCut || nextOf(j).topCut, rim);
  if (o.cap) addStrip(NROWS - 1, 0, (j) => rings[j].botCut && nextOf(j).botCut, rim);
  else addStrip(NROWS - 1, 0, (j) => rings[j].botCut || nextOf(j).botCut, rim);

  // ---------------------------------------------------------------- cap
  let decal: MeshBuilder | null = null;
  const capContours: THREE.Vector2[][] = [];
  if (o.cap) {
    decal = new MeshBuilder();
    const { zbi, zbo } = prof;
    const starts = rings.map((r) => new THREE.Vector2(r.start.x, r.start.y));
    const cut = rings.map((r) => r.botCut);
    const pieces: { contour: THREE.Vector2[]; holes: THREE.Vector2[][] }[] = [];
    const wallLoops: { pts: THREE.Vector2[]; closed: boolean }[] = [];
    const holePts = (h: HolePoly) => {
      const a: THREE.Vector2[] = [];
      for (let i = 0; i < h.pts.length / 2; i++) a.push(new THREE.Vector2(h.pts[i * 2], h.pts[i * 2 + 1]));
      return a;
    };
    if (!cut.some(Boolean)) {
      const holes: THREE.Vector2[][] = [];
      if (o.hole) {
        const hp = holePts(o.hole);
        holes.push(hp);
        wallLoops.push({ pts: hp, closed: true });
      }
      pieces.push({ contour: starts, holes });
    } else if (o.hole) {
      const hp = holePts(o.hole);
      const n = hp.length;
      const nearest = (v: THREE.Vector2) => {
        let bi = 0;
        let bd = Infinity;
        for (let i = 0; i < n; i++) {
          const d = hp[i].distanceToSquared(v);
          if (d < bd) {
            bd = d;
            bi = i;
          }
        }
        return bi;
      };
      // runs of uncut rings
      const firstUncut = cut.findIndex((f, j) => !f && cut[(j - 1 + M) % M]);
      if (firstUncut >= 0) {
        let j = firstUncut;
        const seen = new Set<number>();
        while (!seen.has(j)) {
          seen.add(j);
          const contour: THREE.Vector2[] = [];
          const r0 = j;
          while (!cut[j % M]) {
            contour.push(starts[j % M]);
            j = (j + 1) % M;
          }
          const A = starts[j % M];
          const B = starts[(r0 - 1 + M) % M];
          const arc: THREE.Vector2[] = [A];
          const ia = nearest(A);
          const ib = nearest(B);
          for (let i = ia, guard = 0; guard < n; guard++) {
            const p = hp[i];
            if (p.distanceTo(A) > 0.25 && p.distanceTo(B) > 0.25) arc.push(p);
            if (i === ib) break;
            i = (i - 1 + n) % n;
          }
          arc.push(B);
          contour.push(...arc);
          wallLoops.push({ pts: arc, closed: false });
          pieces.push({ contour, holes: [] });
          // advance to next uncut run
          while (cut[j % M]) j = (j + 1) % M;
        }
      }
    }

    for (const pc of pieces) {
      capContours.push(pc.contour);
      const tris = THREE.ShapeUtils.triangulateShape(pc.contour, pc.holes);
      const all = [...pc.contour, ...pc.holes.flat()];
      const vi = back.vertexCount;
      for (const p of all) back.v(p.x, p.y, zbi, 0, 0, 1, p.x, p.y);
      const vo = back.vertexCount;
      for (const p of all) back.v(p.x, p.y, zbo, 0, 0, -1, p.x, p.y);
      const vd = decal.vertexCount;
      for (const p of all) decal.v(p.x, p.y, zbo - 0.02, 0, 0, -1, 0.5 - p.x / o.W, 0.5 + p.y / o.H);
      for (const t of tris) {
        const a = all[t[0]];
        const b = all[t[1]];
        const cc = all[t[2]];
        const ccw = (b.x - a.x) * (cc.y - a.y) - (b.y - a.y) * (cc.x - a.x) > 0;
        const [i0, i1, i2] = ccw ? [t[0], t[1], t[2]] : [t[0], t[2], t[1]];
        back.tri(vi + i0, vi + i1, vi + i2); // faces +Z (towards the phone)
        back.tri(vo + i0, vo + i2, vo + i1); // faces -Z (outside)
        decal.tri(vd + i0, vd + i2, vd + i1);
      }
    }
    // hole walls (normals point into the hole)
    for (const loop of wallLoops) {
      let pts = loop.pts;
      if (loop.closed) pts = [...pts].reverse().concat([pts[pts.length - 1]]);
      // pts now run CW around the hole (hole on the right of travel)
      const vStart = back.vertexCount;
      const iStart = back.idx.length;
      let s = 0;
      for (let i = 0; i < pts.length; i++) {
        if (i > 0) s += pts[i].distanceTo(pts[i - 1]);
        back.v(pts[i].x, pts[i].y, zbo, 0, 0, 0, s, 0);
        back.v(pts[i].x, pts[i].y, zbi, 0, 0, 0, s, prof.cfg.b);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const p0o = vStart + i * 2;
        const p0i = p0o + 1;
        const p1o = p0o + 2;
        const p1i = p0o + 3;
        back.tri(p0o, p1o, p1i);
        back.tri(p0o, p1i, p0i);
      }
      back.smoothNormals(vStart, iStart);
    }
  }

  return { rim, back, decal, capContours };
}

// ---------------------------------------------------------------------------
// Feature layout derived from PhoneSpec + CaseFeatures
// ---------------------------------------------------------------------------

export interface SideLayout {
  sideCuts: SideCut[];
  bumpsOuter: Bump[];
  bumpsInner: Bump[];
  ribs: RibZone[];
}

/**
 * Button / port / speaker openings and button covers. Mirrors the phone
 * model's placement (phone/phoneGeometry.ts): buttons protrude 0.55 mm and are
 * centred on the main slab (the back half on the Duo).
 */
export function sideLayout(
  spec: PhoneSpec,
  features: CaseFeatures,
  style: CaseStyle,
  e: number,
  buttonZ: number,
  sideDepth: number,
  kkBottom: number,
): SideLayout {
  const sideCuts: SideCut[] = [];
  const bumpsOuter: Bump[] = [];
  const bumpsInner: Bump[] = [];
  const H = spec.heightMm;
  const spans: { seg: 3 | 7; a: number; b: number }[] = [];
  for (const b of spec.buttons) {
    const seg: 3 | 7 = b.side === 'right' ? 7 : 3;
    const yTop = fromTopToY(spec, b.fromTop);
    const yBot = fromTopToY(spec, b.fromTop + b.length);
    const thick = Math.min(b.thickness, sideDepth - e * 1.1);
    spans.push({ seg, a: yBot - 3, b: yTop + 3 });
    if (b.flush || b.kind === 'camera-control' || features.buttons === 'cutout') {
      sideCuts.push({ seg, c0: yBot - 0.8, c1: yTop + 0.8, zc: buttonZ, hz: thick / 2 + 0.45 });
    } else {
      bumpsInner.push({ seg, c0: yBot - 0.2, c1: yTop + 0.2, zc: buttonZ, zh: thick / 2 + 0.15, amp: 0.72, edgeS: 0.45, edgeZ: 0.35 });
      bumpsOuter.push({ seg, c0: yBot - 0.4, c1: yTop + 0.4, zc: buttonZ, zh: thick / 2 + 0.3, amp: 0.95, edgeS: 1.1, edgeZ: 0.8 });
    }
  }
  // USB-C + speaker / mic openings (bottom edge, segment 5)
  const pw = spec.port.width;
  const ph = Math.min(spec.port.height, (sideDepth - 2 * e) * 0.92);
  sideCuts.push({ seg: 5, c0: -(pw / 2 + 1.25), c1: pw / 2 + 1.25, zc: buttonZ, hz: ph / 2 + 0.6 });
  const r = Math.min(0.48, ph * 0.17);
  const W = spec.widthMm;
  const maxX = W / 2 - kkBottom - 0.8;
  for (const s of [-1, 1]) {
    const count = s > 0 ? 7 : 6;
    const a = pw / 2 + 4.8 - 1.0;
    const b = Math.min(maxX, pw / 2 + 4.8 + (count - 1) * 1.75 + 1.0);
    if (b - a > 2) sideCuts.push({ seg: 5, c0: s * a, c1: s * b, zc: buttonZ, hz: r + 0.55 });
  }
  // Rugged grip ribs on the long sides, avoiding buttons
  const ribs: RibZone[] = [];
  if (style === 'rugged') {
    for (const seg of [3, 7] as const) {
      const lo = -H / 2 + 18;
      const hi = H / 2 - 18;
      const blocked = spans.filter((s) => s.seg === seg).sort((p, q) => p.a - q.a);
      let cur = lo;
      for (const bl of blocked) {
        if (bl.a - cur > 9) ribs.push({ seg, c0: cur, c1: Math.min(bl.a, hi), zc: buttonZ, zh: Math.max(0.8, sideDepth / 2 - e * 0.9) });
        cur = Math.max(cur, bl.b);
      }
      if (hi - cur > 9) ribs.push({ seg, c0: cur, c1: hi, zc: buttonZ, zh: Math.max(0.8, sideDepth / 2 - e * 0.9) });
    }
  }
  return { sideCuts, bumpsOuter, bumpsInner, ribs };
}
