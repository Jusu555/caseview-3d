import * as THREE from 'three';
import type { BackPoint, PhoneSpec } from '../../shared/types';

/**
 * Shared geometry helpers used by BOTH the phone models (src/three/phone) and
 * the case generator (src/three/case) so the case outline is guaranteed to be a
 * true offset of the phone outline.
 */

/**
 * Rounded rectangle with "continuous curvature" (squircle-like) corners,
 * centred on the origin. `offset` grows the outline outward by that many mm
 * (radius grows by the same amount, i.e. a true offset curve approximation).
 * `segments` = points per corner.
 */
export function continuousRoundedRect(
  width: number,
  height: number,
  radius: number,
  offset = 0,
  segments = 24,
): THREE.Shape {
  const w = width / 2 + offset;
  const h = height / 2 + offset;
  const r = Math.max(0.01, Math.min(radius + offset, w, h));
  // Superellipse exponent: 2 = circular, higher = smoother "Apple" corner blend.
  const n = 2.6;
  // Extend the corner region a bit so the blend into the straight edge is gentle.
  const k = r * 1.18;
  const shape = new THREE.Shape();
  const kk = Math.min(k, w, h);
  let first = true;
  const corner = (cx: number, cy: number, startAngle: number) => {
    for (let i = 0; i <= segments; i++) {
      const t = startAngle + (i / segments) * (Math.PI / 2);
      const c = Math.cos(t);
      const s = Math.sin(t);
      const px = cx + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * kk;
      const py = cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * kk;
      if (first) {
        shape.moveTo(px, py);
        first = false;
      } else shape.lineTo(px, py);
    }
  };
  // Counter-clockwise, starting at the top-right corner.
  corner(w - kk, h - kk, 0);
  corner(-w + kk, h - kk, Math.PI / 2);
  corner(-w + kk, -h + kk, Math.PI);
  corner(w - kk, -h + kk, (3 * Math.PI) / 2);
  shape.closePath();
  return shape;
}

/** Plain rounded rect (circular corners) centred at (cx, cy). Useful for camera islands / cutouts. */
export function roundedRectPath(
  cx: number,
  cy: number,
  width: number,
  height: number,
  radius: number,
  path: THREE.Path = new THREE.Path(),
  segments = 16,
): THREE.Path {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w, h);
  path.moveTo(cx + w - r, cy - h);
  path.absarc(cx + w - r, cy - h + r, r, -Math.PI / 2, 0, false);
  path.lineTo(cx + w, cy + h - r);
  path.absarc(cx + w - r, cy + h - r, r, 0, Math.PI / 2, false);
  path.lineTo(cx - w + r, cy + h);
  path.absarc(cx - w + r, cy + h - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(cx - w, cy - h + r);
  path.absarc(cx - w + r, cy - h + r, r, Math.PI, Math.PI * 1.5, false);
  path.closePath();
  void segments;
  return path;
}

/**
 * Convert a back-view point (mm from top-left of the back, viewed from behind)
 * into world X/Y (mm, origin at phone centre, +X = right edge seen from screen).
 * Looking at the back, the viewer's left is world +X.
 */
export function backToWorld(spec: Pick<PhoneSpec, 'widthMm' | 'heightMm'>, p: BackPoint): { x: number; y: number } {
  return { x: spec.widthMm / 2 - p.x, y: spec.heightMm / 2 - p.y };
}

/** World Y (mm) of a point measured `fromTop` mm down from the top edge. */
export const fromTopToY = (spec: Pick<PhoneSpec, 'heightMm'>, fromTop: number) => spec.heightMm / 2 - fromTop;

/** Scene scale: geometry is authored in mm, the viewer renders in metres. */
export const MM = 0.001;
