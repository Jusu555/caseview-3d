import type { PhoneSpec } from '../../shared/types';
import { duoFold } from '../shared/fold';

/**
 * Derived (non-catalog) layout numbers for the procedural phone. Everything in mm.
 *
 * Body cross-section: a rounded slab of depth D whose side profile is a
 * "stadium" with edge radius e. The front glass starts `frontGlassAngle` along
 * the front edge arc; glass-back models have their back glass start
 * `backGlassAngle` along the back edge arc.
 */
export interface BodyLayout {
  /** Edge radius actually used (clamped so the side has a straight band). */
  e: number;
  /** Angle (rad) along the front arc where frame ends and glass starts (0 = side, PI/2 = face). */
  frontGlassAngle: number;
  /** Angle along the back arc where back glass ends (0 = back face). null = metal unibody back. */
  backGlassAngle: number | null;
  /** Inset of the glass edge from the body outline, mm. */
  glassInset: number;
  /** Inset of the active display from the body outline, mm. */
  displayInset: number;
  /** Inset of the camera plateau / module side walls from the outline, mm. */
  moduleInset: number;
}

export function bodyLayout(spec: PhoneSpec, slabDepth = spec.depthMm): BodyLayout {
  const e = Math.min(spec.edgeRadiusMm, slabDepth * 0.42);
  const frontGlassAngle = (52 * Math.PI) / 180;
  const unibody = spec.colors.every((c) => c.finish === 'anodized-aluminum');
  const backGlassAngle = unibody ? null : (40 * Math.PI) / 180;
  const glassInset = e * (1 - Math.cos(frontGlassAngle));
  return {
    e,
    frontGlassAngle,
    backGlassAngle,
    glassInset,
    displayInset: glassInset + spec.bezelMm,
    moduleInset: Math.max(0.5, e * 0.5),
  };
}

/** Z extent of each slab: regular phones have one, the Duo has two halves. */
export function slabs(spec: PhoneSpec) {
  if (!spec.foldable) return { single: { z0: -spec.depthMm / 2, z1: spec.depthMm / 2 } } as const;
  const f = duoFold(spec, 0);
  return {
    back: { z0: f.backHalfZ[0], z1: f.backHalfZ[1] },
    front: { z0: f.frontHalfZ[0], z1: f.frontHalfZ[1] },
  } as const;
}

/** Height (z drop below the front face) of the front glass at a given inset from the outline. */
export function frontDropAtInset(e: number, inset: number) {
  if (inset >= e) return 0;
  const d = e - inset;
  return e - Math.sqrt(Math.max(0, e * e - d * d));
}
