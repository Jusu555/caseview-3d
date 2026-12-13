import { useEffect, useRef } from 'react';
import { isPhoneId, useStudio, validColor } from './store';

/**
 * Two-way sync between the studio state and the query string:
 *   ?phone=iphone-18-pro&color=silver&case=<encoded url | demo:<id>>
 * Restores on first mount (auto-scanning a case URL) and then mirrors
 * state changes with history.replaceState.
 */
export function useUrlSync() {
  const restored = useRef(false);

  // Restore once.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const params = new URLSearchParams(window.location.search);
    const phone = params.get('phone');
    const color = params.get('color');
    const kase = params.get('case');
    const st = useStudio.getState();

    if (isPhoneId(phone)) {
      useStudio.setState({ phoneId: phone, colorId: validColor(phone, color), mode: 'studio' });
    } else if (color) {
      st.setColor(color);
    }

    if (kase) {
      if (kase.startsWith('demo:')) {
        const id = kase.slice(5);
        void st.loadDemoCases().then((cases) => {
          const hit = cases.find((c) => c.id === id);
          if (hit) useStudio.getState().applyDemo(hit);
        });
      } else if (/^https?:\/\//i.test(kase)) {
        void st.scanFromUrl(kase);
      }
    }
  }, []);

  // Mirror state -> URL.
  useEffect(() => {
    const write = () => {
      const { phoneId, colorId, caseUrl, caseDemoId, scan, mode } = useStudio.getState();
      const params = new URLSearchParams(window.location.search);
      if (mode === 'studio') {
        params.set('phone', phoneId);
        params.set('color', colorId);
      } else {
        params.delete('phone');
        params.delete('color');
      }
      // Keep the pending case URL while a restored scan is in flight.
      const kase = caseUrl ?? (caseDemoId ? `demo:${caseDemoId}` : scan.status === 'scanning' && scan.input ? scan.input : null);
      if (kase) params.set('case', kase);
      else params.delete('case');
      const qs = params.toString();
      const next = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
      if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
        window.history.replaceState(window.history.state, '', next);
      }
    };
    write();
    return useStudio.subscribe((s, p) => {
      if (
        s.phoneId !== p.phoneId ||
        s.colorId !== p.colorId ||
        s.caseUrl !== p.caseUrl ||
        s.caseDemoId !== p.caseDemoId ||
        s.mode !== p.mode ||
        s.scan.status !== p.scan.status
      ) {
        write();
      }
    });
  }, []);
}
