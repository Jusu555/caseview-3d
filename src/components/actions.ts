import { flushSync } from 'react-dom';
import { useStudio } from '../state/store';
import type { PhoneModelId } from '../shared/types';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

type VTDoc = Document & { startViewTransition?: (cb: () => void) => unknown };

/** Run a state update inside a View Transition (if supported) so the try-on stage morphs smoothly. */
export function morph(update: () => void) {
  const d = document as VTDoc;
  if (!reducedMotion() && typeof d.startViewTransition === 'function') {
    try {
      d.startViewTransition(() => flushSync(update));
      return;
    } catch {
      /* fall through */
    }
  }
  update();
}

export function scrollToTryOn() {
  const el = document.getElementById('try-on');
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY;
  if (Math.abs(window.scrollY - top) > 4) window.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/** Expand the hero into the try-on studio (optionally applying an update in the same transition). */
export function enterStudio(update?: () => void) {
  const run = () => {
    update?.();
    const st = useStudio.getState();
    if (st.mode !== 'studio') st.setMode('studio');
  };
  if (useStudio.getState().mode === 'studio') run();
  else morph(run);
  scrollToTryOn();
}

export function exitStudio() {
  morph(() => useStudio.getState().setMode('intro'));
  scrollToTryOn();
}

export function tryModel(id: PhoneModelId) {
  enterStudio(() => useStudio.getState().setPhone(id));
}

/** Open the hidden photo-upload input. */
export function openFilePicker() {
  document.getElementById('case-file')?.click();
}

/** Move focus to the case URL input (whichever form is mounted). */
export function focusCaseInput() {
  scrollToTryOn();
  requestAnimationFrame(() => {
    const el = document.getElementById('case-url') as HTMLInputElement | null;
    el?.focus({ preventScroll: true });
  });
}
