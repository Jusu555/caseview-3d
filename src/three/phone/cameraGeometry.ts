import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Lens, PhoneSpec } from '../../shared/types';
import { backToWorld, roundedRectPath } from '../shared/geometry';
import type { Outline } from './bodyGeometry';

/**
 * Camera module geometry. World coordinates (mm), the module sits on the back
 * face (z = z0) and rises towards -Z by `camera.raise`.
 */

export interface ModuleGeometry {
  body: THREE.BufferGeometry;
  /** World z of the module top surface. */
  zTop: number;
  /** World outline of the module (for reference / debugging). */
  outline: THREE.Vector2[];
}

/** World-space outline polygon of the raised camera module (CCW). */
export function moduleOutline(spec: PhoneSpec, outline: Outline, inset: number): THREE.Vector2[] {
  const cam = spec.camera;
  const H = spec.heightMm;
  if (cam.kind === 'plateau-full') {
    const cr = cam.cornerRadius;
    const yBottom = H / 2 - (cam.y + cam.height);
    // Inner ring of the body outline
    const ring = outline.pts.map((p, i) => new THREE.Vector2(p.x - outline.normals[i].x * inset, p.y - outline.normals[i].y * inset));
    const followTop = cam.y <= 4.5;
    if (followTop) {
      const ycut = yBottom + cr;
      // find right/left x of the ring at ycut (straight sides)
      let xr = -Infinity;
      let xl = Infinity;
      for (const p of ring) {
        if (Math.abs(p.y) < H / 2 - spec.cornerRadiusMm * 1.3) {
          xr = Math.max(xr, p.x);
          xl = Math.min(xl, p.x);
        }
      }
      const pts: THREE.Vector2[] = [new THREE.Vector2(xr, ycut)];
      // collect ring points above ycut in CCW order starting from the right side
      const N = ring.length;
      // start index: the right-most point with smallest y above ycut
      let start = 0;
      let bestY = Infinity;
      for (let i = 0; i < N; i++) {
        const p = ring[i];
        if (p.x > 0 && p.y > ycut && p.y < bestY) {
          bestY = p.y;
          start = i;
        }
      }
      for (let k = 0; k < N; k++) {
        const p = ring[(start + k) % N];
        if (p.y <= ycut) break;
        pts.push(p.clone());
      }
      pts.push(new THREE.Vector2(xl, ycut));
      const arc = (cx: number, cy: number, a0: number, a1: number) => {
        const n = 16;
        for (let i = 1; i <= n; i++) {
          const a = a0 + ((a1 - a0) * i) / n;
          pts.push(new THREE.Vector2(cx + Math.cos(a) * cr, cy + Math.sin(a) * cr));
        }
      };
      arc(xl + cr, ycut, Math.PI, Math.PI * 1.5);
      arc(xr - cr, ycut, Math.PI * 1.5, Math.PI * 2);
      pts.pop(); // last arc point == first point
      return pts;
    }
    // Floating full-width bar (e.g. iPhone Air): stadium spanning the inner width.
    let xr = -Infinity;
    const cy = H / 2 - cam.y - cam.height / 2;
    for (const p of ring) if (Math.abs(p.y - cy) < 1.5) xr = Math.max(xr, p.x);
    const shape = roundedRectPath(0, cy, xr * 2, cam.height, cr, new THREE.Shape());
    return dedupe((shape as THREE.Shape).getPoints(24));
  }
  const c = backToWorld(spec, { x: cam.x + cam.width / 2, y: cam.y + cam.height / 2 });
  const shape = roundedRectPath(c.x, c.y, cam.width, cam.height, cam.cornerRadius, new THREE.Shape());
  return dedupe((shape as THREE.Shape).getPoints(24));
}

function dedupe(pts: THREE.Vector2[]) {
  const out: THREE.Vector2[] = [];
  for (const p of pts) if (!out.length || out[out.length - 1].distanceToSquared(p) > 1e-8) out.push(p);
  if (out.length > 2 && out[0].distanceToSquared(out[out.length - 1]) < 1e-8) out.pop();
  return out;
}

/** Hole radius cut through the module for each lens. */
export const lensHoleRadius = (l: Lens) => l.diameter / 2 - 0.35;

/**
 * Extrude a world-space outline towards -Z from the back face.
 * Base is embedded `embed` mm into the body, top surface at z0 - raise.
 */
export function extrudeBack(
  pts: THREE.Vector2[],
  holes: { x: number; y: number; r: number }[],
  z0: number,
  raise: number,
  embed: number,
  bevel: number,
): THREE.BufferGeometry {
  // Mirror X so that after rotateY(PI) the outline lands back in world X.
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(-p.x, p.y)));
  for (const h of holes) {
    const path = new THREE.Path();
    path.absarc(-h.x, h.y, h.r, 0, Math.PI * 2, false);
    shape.holes.push(path);
  }
  const bt = Math.min(bevel, (raise + embed) * 0.45);
  const depth = Math.max(0.01, raise + embed - 2 * bt);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bt,
    bevelSize: bt,
    bevelOffset: -bt,
    bevelSegments: 9,
    curveSegments: 48,
    steps: 1,
  });
  g.rotateY(Math.PI);
  // after rotation z' = -z: top cap at -(depth + bt); base at +bt
  g.translate(0, 0, z0 - raise + depth + bt);
  // Smooth across the bevel rings (a soft fillet) instead of faceted per-face
  // normals, but keep the flat caps exactly flat (group 0): interpolating
  // averaged rim normals across the large cap triangles shows as diagonal streaks.
  const out = toCreasedNormals(g, Math.PI / 4.5);
  const capGroup = out.groups.find((gr) => gr.materialIndex === 0);
  if (capGroup) {
    const n = out.getAttribute('normal') as THREE.BufferAttribute;
    const p = out.getAttribute('position') as THREE.BufferAttribute;
    for (let i = capGroup.start; i < capGroup.start + capGroup.count; i++) {
      // caps are planar in z; front cap (towards -Z) vs base
      n.setXYZ(i, 0, 0, p.getZ(i) < z0 - raise * 0.5 ? -1 : 1);
    }
    n.needsUpdate = true;
  }
  return out;
}

export function buildModule(spec: PhoneSpec, outline: Outline, inset: number, z0: number): ModuleGeometry {
  const cam = spec.camera;
  const pts = moduleOutline(spec, outline, inset);
  const holes = cam.lenses.map((l) => {
    const w = backToWorld(spec, l);
    return { x: w.x, y: w.y, r: lensHoleRadius(l) };
  });
  const body = extrudeBack(pts, holes, z0, cam.raise, 0.4, cam.kind === 'plateau-full' ? 0.8 : 0.6);
  return { body, zTop: z0 - cam.raise, outline: pts };
}

// ---------------------------------------------------------------------------
// Lens assembly (local: lathe axis = +Y pointing away from the module surface,
// y = 0 at the module top surface)
// ---------------------------------------------------------------------------

export interface LensGeometries {
  ring: THREE.BufferGeometry;
  bezel: THREE.BufferGeometry;
  barrel: THREE.BufferGeometry;
  element: THREE.BufferGeometry;
  floor: THREE.BufferGeometry;
  glints: THREE.BufferGeometry;
  cover: THREE.BufferGeometry;
  /** Telephoto only: rounded-square periscope window. */
  square?: THREE.BufferGeometry;
}

const lensCache = new Map<string, LensGeometries>();

const V = (x: number, y: number) => new THREE.Vector2(x, y);

export function lensGeometries(diameter: number, lensRaise: number, moduleDepth: number, kind: Lens['kind']): LensGeometries {
  const key = `${diameter}:${lensRaise}:${moduleDepth}:${kind}`;
  const hit = lensCache.get(key);
  if (hit) return hit;
  const R = diameter / 2;
  const h = lensRaise;
  const rw = Math.max(0.9, R * 0.13);
  const ri = R - rw;
  const seg = 96;

  const ring = new THREE.LatheGeometry(
    [
      V(R + 0.04, -0.4),
      V(R, -0.02),
      V(R, h - 0.32),
      V(R - 0.05, h - 0.15),
      V(R - 0.18, h - 0.03),
      V(R - 0.32, h),
      V(ri + 0.28, h),
      V(ri + 0.1, h - 0.05),
      V(ri + 0.02, h - 0.16),
      V(ri, h - 0.3),
      V(ri, h - 0.5),
    ],
    seg,
  );

  const bottom = -moduleDepth + 0.15;
  const tele = kind === 'telephoto';
  const rb0 = ri * 0.86;
  const bezel = new THREE.LatheGeometry(
    [V(ri + 0.01, h - 0.5), V(ri * 0.93, h - 0.56), V(rb0 + 0.05, h - 0.7), V(rb0, h - 0.9)],
    seg,
  );

  // Stepped barrel: concentric ledges at increasing depth.
  const re = tele ? ri * 0.6 : ri * 0.66;
  const yEnd = bottom + (tele ? 0.25 : 0.45);
  const steps = 4;
  const bpts: THREE.Vector2[] = [V(rb0, h - 0.9)];
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const r0 = rb0 + (re - rb0) * t0;
    const r1 = rb0 + (re - rb0) * t1;
    const y1 = h - 0.9 + (yEnd - (h - 0.9)) * t1;
    bpts.push(V(r0, y1 + 0.06));
    bpts.push(V(r0 - 0.05, y1));
    bpts.push(V(r1, y1 - 0.01));
  }
  bpts.push(V(re, yEnd - 0.1));
  const barrel = new THREE.LatheGeometry(bpts, seg);

  // thin bright glints on two of the ledges
  const glintGeos: THREE.BufferGeometry[] = [];
  for (const i of [1, 3]) {
    const t = i / steps;
    const r = rb0 + (re - rb0) * t;
    const y = h - 0.9 + (yEnd - (h - 0.9)) * t;
    const tor = new THREE.TorusGeometry(r - 0.06, 0.035, 6, seg);
    tor.rotateX(Math.PI / 2);
    tor.translate(0, y + 0.02, 0);
    glintGeos.push(tor);
  }
  const glints = mergeSimple(glintGeos);

  // Front lens element: shallow dome (profile from rim inward so it faces +Y)
  const domeH = tele ? 0.12 : 0.38;
  const dpts: THREE.Vector2[] = [];
  const nd = 24;
  for (let i = 0; i <= nd; i++) {
    const t = i / nd;
    const r = re * (1 - t);
    dpts.push(V(Math.max(r, 0.0001), yEnd - 0.1 + domeH * Math.sqrt(1 - (1 - t) * (1 - t))));
  }
  const element = new THREE.LatheGeometry(dpts, seg);

  const floor = new THREE.CircleGeometry(re + 0.05, seg);
  floor.rotateX(-Math.PI / 2);
  floor.translate(0, yEnd - 0.12, 0);

  const cover = new THREE.CircleGeometry(ri + 0.03, seg);
  cover.rotateX(-Math.PI / 2);
  cover.translate(0, h - 0.3, 0);

  let square: THREE.BufferGeometry | undefined;
  if (tele) {
    const s = re * 1.25;
    const shape = roundedRectPath(0, 0, s, s * 0.92, s * 0.18, new THREE.Shape()) as THREE.Shape;
    const g = new THREE.ShapeGeometry(shape, 12);
    const pos = g.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / s + 0.5;
      uv[i * 2 + 1] = pos.getY(i) / s + 0.5;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.rotateX(-Math.PI / 2);
    g.translate(0, yEnd + 0.06, 0);
    square = g;
  }

  const out: LensGeometries = { ring, bezel, barrel, element, floor, glints, cover, square };
  lensCache.set(key, out);
  return out;
}

function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // tiny local merge to avoid importing utils here
  let vCount = 0;
  let iCount = 0;
  for (const g of geos) {
    vCount += g.getAttribute('position').count;
    iCount += g.getIndex()!.count;
  }
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const idx = new Uint32Array(iCount);
  let vo = 0;
  let io = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    pos.set(p.array as Float32Array, vo * 3);
    nor.set(n.array as Float32Array, vo * 3);
    const ix = g.getIndex()!;
    for (let i = 0; i < ix.count; i++) idx[io + i] = ix.getX(i) + vo;
    vo += p.count;
    io += ix.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** Small flush disc stack (flash / LiDAR / mic) facing +Y in lens-local space. */
export function discGeometry(radius: number, y: number, seg = 48) {
  const g = new THREE.CircleGeometry(radius, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/** Shallow annulus ring facing +Y. */
export function annulusGeometry(rIn: number, rOut: number, y: number, seg = 64) {
  const g = new THREE.RingGeometry(rIn, rOut, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}
