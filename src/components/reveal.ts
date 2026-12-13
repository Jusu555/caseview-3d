import { useEffect } from 'react';
import { prefersReducedMotion } from '../state/store';

/**
 * Subtle reveal-on-scroll. Any element with a `data-reveal` attribute fades/slides
 * in the first time it enters the viewport. Elements added later are picked up via
 * a MutationObserver. Disabled entirely under prefers-reduced-motion.
 */
export function useRevealObserver() {
  useEffect(() => {
    const root = document.documentElement;
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;
    root.classList.add('reveal-ready');

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    );
    const scan = () => document.querySelectorAll('[data-reveal]:not(.is-in)').forEach((el) => io.observe(el));
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      root.classList.remove('reveal-ready');
    };
  }, []);
}
