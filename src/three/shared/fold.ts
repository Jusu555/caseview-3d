import type { PhoneSpec } from '../../shared/types';

/**
 * iPhone Duo (book-style foldable) hinge convention, shared by phone + case so
 * the case halves move exactly with the phone halves.
 *
 * Closed: two halves stacked along Z, separated by a small hinge gap.
 *   - BACK half  (has the rear camera on its -Z face) is FIXED: z ∈ [-D/2, -gap/2]
 *   - FRONT half (has the cover display on its +Z face): z ∈ [gap/2, D/2]
 *   - Inner (folding) display lives on the two inward faces (z = ±gap/2).
 * Opening: the FRONT half rotates about an axis parallel to Y passing through
 *   (x = -W/2, z = 0) by angle = -fold * PI (rotation.y). At fold = 1 both halves
 *   lie flat side by side at z ∈ [-D/2, -gap/2], inner display facing +Z,
 *   spanning x ∈ [-3W/2, W/2].
 *
 * Usage (R3F):
 *   const f = duoFold(spec, fold);
 *   <group position={f.pivot}>                // pivot group
 *     <group rotation={[0, f.angle, 0]}>
 *       <group position={f.unpivot}> ...front half... </group>
 *     </group>
 *   </group>
 */
export function duoFold(spec: PhoneSpec, fold: number) {
  const W = spec.widthMm;
  const D = spec.depthMm;
  const halfDepth = spec.foldable?.openDepthMm ?? D / 2;
  const gap = Math.max(0, D - 2 * halfDepth);
  const t = Math.min(1, Math.max(0, fold));
  return {
    halfDepth,
    gap,
    backHalfZ: [-D / 2, -gap / 2] as const,
    frontHalfZ: [gap / 2, D / 2] as const,
    pivot: [-W / 2, 0, 0] as [number, number, number],
    unpivot: [W / 2, 0, 0] as [number, number, number],
    angle: -t * Math.PI,
    /** World-space X centre of the whole device, useful for re-centring the camera. */
    centerX: -t * (W / 2),
  };
}
