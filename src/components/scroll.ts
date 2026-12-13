import { prefersReducedMotion, useStudio } from '../state/store';
import type { PhoneModelId } from '../shared/types';

const behavior = (): ScrollBehavior => (prefersReducedMotion() ? 'auto' : 'smooth');

/** Scroll the hero (the try-on stage) back into view. */
export function scrollToStage() {
  try {
    window.scrollTo({ top: 0, behavior: behavior() });
  } catch {
    window.scrollTo(0, 0);
  }
}

export function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: behavior(), block: 'start' });
}

/** Bring the primary call to action into view and focus it. */
export function focusPrimaryAction() {
  scrollToStage();
  window.setTimeout(
    () => {
      const input = document.getElementById('case-url') as HTMLInputElement | null;
      const target = input ?? (document.getElementById('try-another') as HTMLElement | null);
      target?.focus({ preventScroll: true });
    },
    prefersReducedMotion() ? 0 : 450,
  );
}

/** Select a model from anywhere on the page and return to the stage. */
export function selectModel(id: PhoneModelId) {
  useStudio.getState().setPhone(id);
  scrollToStage();
}

/** Open the hidden photo-upload input. */
export function openFilePicker() {
  document.getElementById('case-file')?.click();
}
