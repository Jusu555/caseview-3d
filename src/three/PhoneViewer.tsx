/**
 * CONTRACT (owned by the 3D agent — implementation pending).
 * The UI imports ONLY this component from src/three.
 */
import type { CaseSpec, PhoneModelId } from '../shared/types';

export type ViewPreset = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'three-quarter' | 'camera-closeup';

export interface PhoneViewerProps {
  phoneId: PhoneModelId;
  colorId: string;
  /** Case to fit; null = bare phone. */
  caseSpec: CaseSpec | null;
  /** Toggle the case visibility without unloading it (for before/after). */
  showCase: boolean;
  /** Animate the camera to a preset; change `viewNonce` to re-trigger the same preset. */
  view?: ViewPreset;
  viewNonce?: number;
  autoRotate?: boolean;
  /** 0 = phone/case fitted, 1 = case pulled away from the phone (exploded view). */
  explode?: number;
  /** iPhone Duo only: 0 = closed, 1 = fully open. */
  fold?: number;
  /** Show the lock screen wallpaper on the display. */
  screenOn?: boolean;
  /** Studio background tone. */
  background?: 'light' | 'dark';
  className?: string;
  /** Called with a PNG data URL when `captureNonce` changes (for "Save image"). */
  captureNonce?: number;
  onCapture?: (dataUrl: string) => void;
}

export default function PhoneViewer(_props: PhoneViewerProps) {
  return <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#888' }}>3D viewer loading…</div>;
}
