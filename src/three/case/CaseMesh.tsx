/**
 * CONTRACT (owned by the case-generator agent — implementation pending).
 * Rendered by PhoneViewer inside the same mm-space group as the phone.
 */
import type { CaseSpec, PhoneSpec } from '../../shared/types';

export interface CaseMeshProps {
  phone: PhoneSpec;
  caseSpec: CaseSpec;
  /** 0 = fitted on the phone, 1 = pulled back along -Z for an exploded view. */
  explode: number;
  /** iPhone Duo only: 0 closed .. 1 open (see src/three/shared/fold.ts). */
  fold: number;
  visible: boolean;
}

export default function CaseMesh(_props: CaseMeshProps) {
  return null;
}
