import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Low-level geometry builders for the phone body: an outline is sampled once,
 * then a 2D side profile (offset from the outline, z) is swept around it.
 * Normals are analytic so the rounded edges shade perfectly smoothly.
 */

export interface Outline {
  pts: THREE.Vector2[];
  normals: THREE.Vector2[];
  /** Arc length at each point (mm). */
  s: number[];
  perimeter: number;
}

export function sampleOutline(shape: THREE.Shape, maxSegment = 2.5): Outline {
  const raw = shape.getPoints(1);
  const pts: THREE.Vector2[] = [];
  for (const p of raw) {
    if (pts.length && pts[pts.length - 1].distanceToSquared(p) < 1e-10) continue;
    pts.push(p.clone());
  }
  if (pts.length > 2 && pts[0].distanceToSquared(pts[pts.length - 1]) < 1e-10) pts.pop();
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
  // Subdivide long straight runs so texture/anisotropy interpolation stays well-behaved.
  const dense: THREE.Vector2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = a.distanceTo(b);
    const n = Math.max(1, Math.ceil(len / maxSegment));
    for (let k = 0; k < n; k++) dense.push(a.clone().lerp(b, k / n));
  }
  const N = dense.length;
  const normals: THREE.Vector2[] = [];
  for (let i = 0; i < N; i++) {
    const prev = dense[(i - 1 + N) % N];
    const cur = dense[i];
    const next = dense[(i + 1) % N];
    const d1 = cur.clone().sub(prev).normalize();
    const d2 = next.clone().sub(cur).normalize();
    // CCW outline: outward normal of direction (dx,dy) is (dy,-dx)
    const n = new THREE.Vector2(d1.y + d2.y, -d1.x - d2.x).normalize();
    normals.push(n);
  }
  const s: number[] = [0];
  for (let i = 1; i < N; i++) s.push(s[i - 1] + dense[i].distanceTo(dense[i - 1]));
  const perimeter = s[N - 1] + dense[0].distanceTo(dense[N - 1]);
  return { pts: dense, normals, s, perimeter };
}

/** Nearest outline point index to (x, y). */
export function nearestOutlineIndex(o: Outline, x: number, y: number) {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < o.pts.length; i++) {
    const d = (o.pts[i].x - x) ** 2 + (o.pts[i].y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

export interface ProfilePt {
  /** Offset along the outline normal (negative = inward). */
  o: number;
  z: number;
  /** Profile normal: outward component and z component. */
  nr: number;
  nz: number;
}

/** Sweep a profile around the outline (closed loop). u = arc length / perimeter, v = profile index / (n-1). */
export function loftBand(outline: Outline, profile: ProfilePt[]): THREE.BufferGeometry {
  const N = outline.pts.length;
  const M = profile.length;
  const pos = new Float32Array((N + 1) * M * 3);
  const nor = new Float32Array((N + 1) * M * 3);
  const uv = new Float32Array((N + 1) * M * 2);
  let k = 0;
  for (let i = 0; i <= N; i++) {
    const ii = i % N;
    const p = outline.pts[ii];
    const n = outline.normals[ii];
    const u = i === N ? 1 : outline.s[ii] / outline.perimeter;
    for (let j = 0; j < M; j++) {
      const pr = profile[j];
      pos[k * 3] = p.x + n.x * pr.o;
      pos[k * 3 + 1] = p.y + n.y * pr.o;
      pos[k * 3 + 2] = pr.z;
      const nx = n.x * pr.nr;
      const ny = n.y * pr.nr;
      const nz = pr.nz;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor[k * 3] = nx / l;
      nor[k * 3 + 1] = ny / l;
      nor[k * 3 + 2] = nz / l;
      uv[k * 2] = u;
      uv[k * 2 + 1] = M > 1 ? j / (M - 1) : 0;
      k++;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M - 1; j++) {
      const a = i * M + j;
      const b = (i + 1) * M + j;
      const c = (i + 1) * M + j + 1;
      const d = i * M + j + 1;
      idx.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Flat cap filling the outline offset by `o` at height z. facing = +1 (front) or -1 (back). */
export function capGeometry(
  outline: Outline,
  o: number,
  z: number,
  facing: 1 | -1,
  bounds: { w: number; h: number },
): THREE.BufferGeometry {
  const contour = outline.pts.map((p, i) => new THREE.Vector2(p.x + outline.normals[i].x * o, p.y + outline.normals[i].y * o));
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  const pos = new Float32Array(contour.length * 3);
  const nor = new Float32Array(contour.length * 3);
  const uv = new Float32Array(contour.length * 2);
  contour.forEach((p, i) => {
    pos.set([p.x, p.y, z], i * 3);
    nor.set([0, 0, facing], i * 3);
    // uv: for the back face, u runs left->right as seen from behind (i.e. -X)
    uv.set([facing === 1 ? p.x / bounds.w + 0.5 : 0.5 - p.x / bounds.w, p.y / bounds.h + 0.5], i * 2);
  });
  const idx: number[] = [];
  for (const f of faces) {
    const [a, b, c] = [contour[f[0]], contour[f[1]], contour[f[2]]];
    const ccw = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
    if (ccw === (facing === 1)) idx.push(f[0], f[1], f[2]);
    else idx.push(f[0], f[2], f[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export interface SlabOptions {
  z0: number;
  z1: number;
  e: number;
  /** Angle along the front arc where glass starts. */
  frontGlassAngle: number;
  /** null = metal back (frame continues to the back face). */
  backGlassAngle: number | null;
  bounds: { w: number; h: number };
  arcSegments?: number;
}

export interface SlabGeometries {
  frame: THREE.BufferGeometry;
  /** Back face (+ back glass arc when glass-backed). */
  back: THREE.BufferGeometry;
  /** Front glass arc + front face. */
  front: THREE.BufferGeometry;
  /** Dark gasket grooves between glass and frame. */
  seam: THREE.BufferGeometry;
}

const SEAM_ANGLE = 0.035; // rad width of the gasket groove along the arc
const SEAM_DEPTH = 0.07; // mm

/** Rounded slab: frame band + front glass + back panel + gasket seams. */
export function buildSlab(outline: Outline, opt: SlabOptions): SlabGeometries {
  const { z0, z1, e, bounds } = opt;
  const seg = opt.arcSegments ?? 14;
  const back = (phi: number): ProfilePt => ({
    o: -e + e * Math.sin(phi),
    z: z0 + e * (1 - Math.cos(phi)),
    nr: Math.sin(phi),
    nz: -Math.cos(phi),
  });
  const front = (psi: number): ProfilePt => ({
    o: -e + e * Math.cos(psi),
    z: z1 - e + e * Math.sin(psi),
    nr: Math.cos(psi),
    nz: Math.sin(psi),
  });
  const range = (a: number, b: number, f: (t: number) => ProfilePt, minSeg = 2) => {
    const n = Math.max(minSeg, Math.ceil((Math.abs(b - a) / (Math.PI / 2)) * seg));
    const out: ProfilePt[] = [];
    for (let i = 0; i <= n; i++) out.push(f(a + ((b - a) * i) / n));
    return out;
  };
  const sink = (p: ProfilePt, d: number): ProfilePt => ({ ...p, o: p.o - p.nr * d, z: p.z - p.nz * d });

  const frameProfile: ProfilePt[] = [];
  const backBands: THREE.BufferGeometry[] = [];
  const seamBands: THREE.BufferGeometry[] = [];

  const bg = opt.backGlassAngle;
  if (bg != null) {
    backBands.push(loftBand(outline, range(0, bg, back)));
    const a = back(bg);
    const b = back(bg + SEAM_ANGLE);
    seamBands.push(loftBand(outline, [a, sink(a, SEAM_DEPTH), sink(b, SEAM_DEPTH), b]));
    frameProfile.push(...range(bg + SEAM_ANGLE, Math.PI / 2, back));
  } else {
    frameProfile.push(...range(0, Math.PI / 2, back));
  }
  // straight side
  frameProfile.push({ o: 0, z: (z0 + z1) / 2, nr: 1, nz: 0 });
  const fg = opt.frontGlassAngle;
  frameProfile.push(...range(0, fg - SEAM_ANGLE, front));
  {
    const a = front(fg - SEAM_ANGLE);
    const b = front(fg);
    seamBands.push(loftBand(outline, [a, sink(a, SEAM_DEPTH), sink(b, SEAM_DEPTH), b]));
  }
  const frontArc = loftBand(outline, range(fg, Math.PI / 2, front));
  const frontCap = capGeometry(outline, -e, z1, 1, bounds);
  const backCap = capGeometry(outline, -e, z0, -1, bounds);
  backBands.push(backCap);

  return {
    frame: loftBand(outline, frameProfile),
    back: mergeGeometries(backBands, false)!,
    front: mergeGeometries([frontArc, frontCap], false)!,
    seam: mergeGeometries(seamBands, false)!,
  };
}

/** Remap the uv of a planar (XY) geometry to 0..1 over the given bounds. */
export function planarUV(g: THREE.BufferGeometry, minX: number, maxX: number, minY: number, maxY: number, flipX = false) {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    let u = (pos.getX(i) - minX) / (maxX - minX);
    if (flipX) u = 1 - u;
    uv[i * 2] = u;
    uv[i * 2 + 1] = (pos.getY(i) - minY) / (maxY - minY);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Flat ShapeGeometry facing +Z at height z with uv normalised to its bounding box. */
export function flatShape(shape: THREE.Shape, z: number, curveSegments = 24) {
  const g = new THREE.ShapeGeometry(shape, curveSegments);
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  planarUV(g, bb.min.x, bb.max.x, bb.min.y, bb.max.y);
  g.translate(0, 0, z);
  return g;
}
