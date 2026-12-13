import * as THREE from 'three';
import type { PhoneSpec } from '../../shared/types';
import { continuousRoundedRect } from './geometry';

/**
 * Plan-view outline helpers shared by phone + case.
 *
 * For every non-foldable model `phoneOutline()` is EXACTLY
 * `continuousRoundedRect(widthMm, heightMm, cornerRadiusMm, offset)`.
 *
 * iPhone Duo halves use a tighter radius on the two hinge-side corners (-X
 * edge, i.e. top-left / bottom-left as seen from the screen) so the halves meet
 * cleanly at the hinge when unfolded. Use `phoneOutline(spec, offset)` for the
 * Duo case halves to match.
 */

/** Corner radius used on the hinge (-X) side of each iPhone Duo half, mm. */
export const DUO_HINGE_CORNER_RADIUS = 3.2;

export interface CornerRadii {
  /** top-right (+X,+Y) */
  tr: number;
  /** top-left (-X,+Y) */
  tl: number;
  /** bottom-left (-X,-Y) */
  bl: number;
  /** bottom-right (+X,-Y) */
  br: number;
}

/**
 * Same superellipse corner construction as continuousRoundedRect(), but with
 * an individual radius per corner. Centred on the origin, CCW from top-right.
 */
export function continuousRoundedRectCorners(
  width: number,
  height: number,
  radii: CornerRadii,
  offset = 0,
  segments = 24,
): THREE.Shape {
  const w = width / 2 + offset;
  const h = height / 2 + offset;
  const n = 2.6;
  const shape = new THREE.Shape();
  let first = true;
  const corner = (sx: number, sy: number, radius: number, startAngle: number) => {
    const r = Math.max(0.01, Math.min(radius + offset, w, h));
    const kk = Math.min(r * 1.18, w, h);
    const cx = sx * (w - kk);
    const cy = sy * (h - kk);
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
  corner(1, 1, radii.tr, 0);
  corner(-1, 1, radii.tl, Math.PI / 2);
  corner(-1, -1, radii.bl, Math.PI);
  corner(1, -1, radii.br, (3 * Math.PI) / 2);
  shape.closePath();
  return shape;
}

/** Corner radii of the phone body (per half for the Duo). */
export function phoneCornerRadii(spec: PhoneSpec): CornerRadii {
  const R = spec.cornerRadiusMm;
  if (spec.foldable) {
    const r = Math.min(R, DUO_HINGE_CORNER_RADIUS);
    return { tr: R, tl: r, bl: r, br: R };
  }
  return { tr: R, tl: R, bl: R, br: R };
}

/** Plan-view outline of the phone body (one half for the Duo), grown by `offset` mm. */
export function phoneOutline(spec: PhoneSpec, offset = 0, segments = 24): THREE.Shape {
  if (!spec.foldable) return continuousRoundedRect(spec.widthMm, spec.heightMm, spec.cornerRadiusMm, offset, segments);
  return continuousRoundedRectCorners(spec.widthMm, spec.heightMm, phoneCornerRadii(spec), offset, segments);
}
