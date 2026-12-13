import type { ViewPreset } from '../three/PhoneViewer';

export const VIEWS: { id: ViewPreset; label: string; long: string; key: string }[] = [
  { id: 'front', label: 'Front', long: 'Front view', key: '1' },
  { id: 'back', label: 'Back', long: 'Back view', key: '2' },
  { id: 'left', label: 'Left', long: 'Left side', key: '3' },
  { id: 'right', label: 'Right', long: 'Right side', key: '4' },
  { id: 'top', label: 'Top', long: 'Top edge', key: '5' },
  { id: 'bottom', label: 'Bottom', long: 'Bottom edge', key: '6' },
  { id: 'three-quarter', label: '3/4', long: 'Three-quarter view', key: '7' },
  { id: 'camera-closeup', label: 'Camera', long: 'Camera close-up', key: '8' },
];

export const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['1', '–', '8'], label: 'Camera views (Front … Camera close-up)' },
  { keys: ['C'], label: 'Case on / off' },
  { keys: ['R'], label: 'Auto-rotate' },
  { keys: ['F'], label: 'Fullscreen' },
  { keys: ['?'], label: 'Show / hide shortcuts' },
  { keys: ['Esc'], label: 'Close this panel' },
];
