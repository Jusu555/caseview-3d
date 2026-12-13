import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CaseFeatures, PhoneSpec } from '../../shared/types';
import { backToWorld } from '../shared/geometry';
import { MeshBuilder } from './builder';
import { holeContains, holeSdf, type HolePoly } from './holes';
import type { CaseOutline } from './outline';
import type { ProfilePaths } from './profile';

/** World z of the camera lens tops (back faces -Z, so more negative = prouder). */
export function lensTopZ(spec: PhoneSpec, zb: number) {
  return zb - spec.camera.raise - spec.camera.lensRaise;
}

/**
 * Raised camera lip: a rounded bead swept around the camera hole. Its feet are
 * sunk into the shell (on the flat back or on the curved side walls around a
 * full-width plateau), its top sits `cameraLipMm` beyond the lens tops.
 */
export function buildCameraLip(
  spec: PhoneSpec,
  features: CaseFeatures,
  hole: HolePoly,
  prof: ProfilePaths,
  outline: CaseOutline,
): THREE.BufferGeometry {
  const { c, t } = prof.cfg;
  const zTop = Math.min(lensTopZ(spec, prof.cfg.zb) - Math.max(0.15, features.cameraLipMm), prof.zbo - 0.5);
  const n = hole.pts.length / 2;
  // resample to ~0.35 mm
  const src: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) src.push(new THREE.Vector2(hole.pts[i * 2], hole.pts[i * 2 + 1]));
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) {
    const a = src[i];
    const b = src[(i + 1) % n];
    const m = Math.max(1, Math.ceil(a.distanceTo(b) / 0.5));
    for (let k = 0; k < m; k++) pts.push(a.clone().lerp(b, k / m));
  }
  const N = pts.length;
  const wL = Math.max(1.0, Math.min(1.6, t * 1.1));
  const surfZ = (x: number, y: number) => prof.outerBackZ(outline.sdf(x, y));
  const PROF = 16;
  const b = new MeshBuilder();
  for (let i = 0; i <= N; i++) {
    const p = pts[i % N];
    const prev = pts[(i - 1 + N) % N];
    const next = pts[(i + 1) % N];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tl = Math.hypot(tx, ty) || 1;
    const nx = ty / tl; // outward (CCW → right of travel)
    const ny = -tx / tl;
    const dB = outline.sdf(p.x, p.y);
    const w = Math.max(0.35, Math.min(wL, c + t - 0.25 - dB));
    const inN = -0.04;
    const zIn = surfZ(p.x + nx * inN, p.y + ny * inN) + 0.35;
    const zOut = surfZ(p.x + nx * w, p.y + ny * w) + 0.35;
    const rr = Math.min(0.35, w * 0.3);
    const prof2: [number, number][] = [];
    prof2.push([inN, zIn]);
    prof2.push([inN, zTop + rr]);
    for (let k = 1; k <= 4; k++) {
      const a = Math.PI + (k / 4) * (Math.PI / 2);
      prof2.push([inN + rr + rr * Math.cos(a), zTop + rr + rr * Math.sin(a)]);
    }
    const n0 = inN + rr;
    for (let k = 1; k <= PROF - 6; k++) {
      const s = k / (PROF - 6);
      const e = 0.5 - 0.5 * Math.cos(Math.PI * s);
      prof2.push([n0 + (w - n0) * s, zTop + (zOut - zTop) * e]);
    }
    const u = i * 0.5;
    for (const [nn, zz] of prof2) b.v(p.x + nx * nn, p.y + ny * nn, zz, 0, 0, 0, u, zz);
  }
  const R = PROF;
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < R - 1; k++) {
      const A = i * R + k;
      const B = (i + 1) * R + k;
      const C = (i + 1) * R + k + 1;
      const D = i * R + k + 1;
      b.tri(A, B, C);
      b.tri(A, C, D);
    }
  }
  b.smoothNormals(0, 0);
  return b.toGeometry();
}

/** Individual metal rings around each lens ("covered-ring" guard). */
export function buildLensRings(spec: PhoneSpec, prof: ProfilePaths): THREE.BufferGeometry {
  const cam = spec.camera;
  const zMod = prof.cfg.zb - cam.raise;
  const geos: THREE.BufferGeometry[] = [];
  for (const l of cam.lenses) {
    const ri = l.diameter / 2 + 0.1;
    const ro = ri + 0.9;
    const h = cam.lensRaise + 0.45;
    const rr = 0.3;
    const pts: THREE.Vector2[] = [];
    pts.push(new THREE.Vector2(ri, -0.2));
    pts.push(new THREE.Vector2(ri, h - rr));
    for (let k = 1; k <= 5; k++) {
      const a = Math.PI - (k / 5) * (Math.PI / 2);
      pts.push(new THREE.Vector2(ri + rr + rr * Math.cos(a), h - rr + rr * Math.sin(a)));
    }
    for (let k = 1; k <= 5; k++) {
      const a = Math.PI / 2 - (k / 5) * (Math.PI / 2);
      pts.push(new THREE.Vector2(ro - rr + rr * Math.cos(a), h - rr + rr * Math.sin(a)));
    }
    pts.push(new THREE.Vector2(ro, -0.2));
    pts.reverse(); // outside goes up → faces point away from the axis
    const g = new THREE.LatheGeometry(pts, 72);
    g.rotateX(-Math.PI / 2); // +Y (height) → -Z (out of the back)
    const p = backToWorld(spec, l);
    g.translate(p.x, p.y, zMod);
    geos.push(g);
  }
  const m = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  return m;
}

/** Roughly where the phone's MagSafe coil sits (world XY). */
export function magsafeCenter(spec: PhoneSpec) {
  const cam = spec.camera;
  const camBottom = spec.heightMm / 2 - (cam.y + cam.height);
  return { x: 0, y: Math.min(spec.heightMm * 0.015, camBottom - 30.5) };
}

export const MAGSAFE = { inner: 23, outer: 27.4, notchW: 4.2, notchH: 8.5 };

/** Segmented magnet ring + alignment notch, `thick` mm, top face at z = 0 (extends to +thick). */
export function buildMagsafeRing(thick: number): THREE.BufferGeometry {
  const segs = 18;
  const gap = 0.022; // rad
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2 + gap - Math.PI / 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2 - gap - Math.PI / 2;
    const s = new THREE.Shape();
    s.absarc(0, 0, MAGSAFE.outer, a0, a1, false);
    s.absarc(0, 0, MAGSAFE.inner, a1, a0, true);
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 10 });
    geos.push(g);
  }
  const notch = new THREE.Shape();
  const { notchW: w, notchH: h } = MAGSAFE;
  const y0 = -MAGSAFE.outer - 0.8;
  const r = 0.8;
  notch.moveTo(-w / 2 + r, y0 - h);
  notch.lineTo(w / 2 - r, y0 - h);
  notch.absarc(w / 2 - r, y0 - h + r, r, -Math.PI / 2, 0, false);
  notch.lineTo(w / 2, y0 - r);
  notch.absarc(w / 2 - r, y0 - r, r, 0, Math.PI / 2, false);
  notch.lineTo(-w / 2 + r, y0);
  notch.absarc(-w / 2 + r, y0 - r, r, Math.PI / 2, Math.PI, false);
  notch.lineTo(-w / 2, y0 - h + r);
  notch.absarc(-w / 2 + r, y0 - h + r, r, Math.PI, Math.PI * 1.5, false);
  geos.push(new THREE.ExtrudeGeometry(notch, { depth: thick, bevelEnabled: false, curveSegments: 8 }));
  const m = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  geos.forEach((g) => g.dispose());
  return creased(m);
}

/** Smooth normals across shallow angles, keep hard creases (flat bevels, box edges). */
export function creased(g: THREE.BufferGeometry, angle = Math.PI / 5): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const out = toCreasedNormals(src, angle);
  if (src !== g) src.dispose();
  if (out !== g) g.dispose();
  return out;
}

/** Thin flat annulus (+ notch) lying in the XY plane facing -Z, for the subtle ring on opaque cases. */
export function buildMagsafeEmboss(): THREE.BufferGeometry {
  const ring = new THREE.RingGeometry(MAGSAFE.inner + 0.2, MAGSAFE.outer - 0.2, 128, 1);
  ring.rotateY(Math.PI); // face -Z
  return ring;
}

/** Folding ring kickstand (closed) + hinge block, sitting on the outer back surface at z = 0 going to -Z. */
export function buildKickstand(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, 25.6, 0, Math.PI * 2, false);
  const h = new THREE.Path();
  h.absarc(0, 0, 21.4, 0, Math.PI * 2, true);
  s.holes.push(h);
  const ring = new THREE.ExtrudeGeometry(s, {
    depth: 0.5,
    bevelEnabled: true,
    bevelThickness: 0.28,
    bevelSize: 0.35,
    bevelSegments: 3,
    curveSegments: 96,
  });
  // z ∈ [-0.28, 0.78] → place on surface going towards -Z
  ring.scale(1, 1, -1);
  flipWinding(ring);
  ring.translate(0, 0, -0.28 + 0.05);
  const block = new THREE.BoxGeometry(9, 3.4, 1.1, 1, 1, 1);
  block.translate(0, -25.6 + 1.0, -0.5);
  const m = mergeGeometries([nonIndexed(ring), nonIndexed(block)])!;
  ring.dispose();
  block.dispose();
  return creased(m);
}

export function flipWinding(g: THREE.BufferGeometry) {
  const idx = g.getIndex();
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, b);
    }
    idx.needsUpdate = true;
    return;
  }
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const n = a.itemSize;
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < n; k++) {
        const t = a.array[(i + 1) * n + k];
        (a.array as Float32Array)[(i + 1) * n + k] = a.array[(i + 2) * n + k];
        (a.array as Float32Array)[(i + 2) * n + k] = t;
      }
    }
    a.needsUpdate = true;
  }
}

/** Lanyard eyelets at both bottom corners. */
export function buildLanyards(outline: CaseOutline, prof: ProfilePaths, cushion: number): THREE.BufferGeometry {
  const { c, t, zb, zf } = prof.cfg;
  const geos: THREE.BufferGeometry[] = [];
  for (const u of [4.5, 6.5]) {
    const p = outline.point(u, c + t + cushion * 0.85 + 0.55);
    const a = outline.point(u - 0.01, 0);
    const bb = outline.point(u + 0.01, 0);
    const ang = Math.atan2(bb.y - a.y, bb.x - a.x);
    const g = new THREE.TorusGeometry(1.35, 0.48, 14, 40);
    g.rotateY(Math.PI / 2); // axis → +X
    g.rotateZ(ang); // axis → outline tangent
    g.translate(p.x, p.y, zb + (zf - zb) * 0.32);
    geos.push(g);
  }
  const m = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  return m;
}

/** Sliding camera cover (open position, parked next to the camera) with rails and grip ridges. */
export function buildSlider(spec: PhoneSpec, hole: HolePoly, prof: ProfilePaths): THREE.BufferGeometry {
  const cam = spec.camera;
  // lens cluster bounds (world)
  let minX = Infinity;
  let maxX = -Infinity;
  for (const l of cam.lenses) {
    const p = backToWorld(spec, l);
    minX = Math.min(minX, p.x - l.diameter / 2);
    maxX = Math.max(maxX, p.x + l.diameter / 2);
  }
  const w = Math.min(maxX - minX + 4, spec.widthMm - 10);
  const cx = (minX + maxX) / 2;
  const h = Math.min(18, (hole.maxY - hole.minY) * 0.55);
  const top = hole.minY - 1.2;
  const shape = new THREE.Shape();
  const r = 3;
  const x0 = cx - w / 2;
  const y0 = top - h;
  shape.moveTo(x0 + r, y0);
  shape.lineTo(x0 + w - r, y0);
  shape.absarc(x0 + w - r, y0 + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x0 + w, top - r);
  shape.absarc(x0 + w - r, top - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x0 + r, top);
  shape.absarc(x0 + r, top - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x0, y0 + r);
  shape.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  const plate = new THREE.ExtrudeGeometry(shape, {
    depth: 0.6,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.3,
    bevelSegments: 3,
    curveSegments: 12,
  });
  plate.scale(1, 1, -1);
  flipWinding(plate);
  plate.translate(0, 0, prof.zbo - 0.25 + 0.1);
  const parts: THREE.BufferGeometry[] = [nonIndexed(plate)];
  // grip ridges
  for (let i = 0; i < 4; i++) {
    const g = new THREE.CapsuleGeometry(0.22, w * 0.42, 4, 8);
    g.rotateZ(Math.PI / 2);
    g.translate(cx, y0 + 2.2 + i * 1.1, prof.zbo - 1.15);
    parts.push(nonIndexed(g));
    g.dispose();
  }
  // rails
  for (const sx of [-1, 1]) {
    const g = new THREE.BoxGeometry(0.8, h + (hole.maxY - hole.minY) * 0.5, 0.7);
    g.translate(cx + sx * (w / 2 + 0.7), top - h / 2 + (hole.maxY - hole.minY) * 0.12, prof.zbo - 0.3);
    parts.push(nonIndexed(g));
    g.dispose();
  }
  plate.dispose();
  const m = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return creased(m);
}

/** Leather stitching: short raised thread segments following the back perimeter. */
export function buildStitching(outline: CaseOutline, prof: ProfilePaths, hole: HolePoly | undefined): THREE.BufferGeometry {
  const d = prof.cfg.dIn - 1.7;
  const step = 2.6;
  const len = 1.7;
  const geos: THREE.BufferGeometry[] = [];
  const per = outline.perimeter;
  const a = { x: 0, y: 0 };
  const b = { x: 0, y: 0 };
  for (let s = 0; s < per; s += step) {
    const u0 = outline.uAt(s);
    const u1 = outline.uAt(s + len);
    outline.point(u0, d, a);
    outline.point(u1, d, b);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (hole && (holeContains(hole, mx, my) || holeSdf(hole, mx, my) < 1.6)) continue;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const g = new THREE.CapsuleGeometry(0.2, Math.max(0.2, L - 0.4), 3, 6);
    g.scale(1, 1, 0.55);
    g.rotateZ(Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2);
    g.translate(mx, my, prof.zbo - 0.03);
    geos.push(nonIndexed(g));
    g.dispose();
  }
  if (!geos.length) return new THREE.BufferGeometry();
  const m = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  return m;
}

/** Count triangles of a geometry (indexed or not). */
export function triCount(g: THREE.BufferGeometry | null | undefined) {
  if (!g) return 0;
  const idx = g.getIndex();
  if (idx) return idx.count / 3;
  const p = g.getAttribute('position');
  return p ? p.count / 3 : 0;
}

/** toNonIndexed() that returns a copy for already non-indexed geometry (no console warning). */
function nonIndexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return g.index ? g.toNonIndexed() : g.clone();
}
