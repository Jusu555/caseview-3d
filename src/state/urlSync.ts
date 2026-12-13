import { useEffect, useRef } from 'react';
import { PHONES } from '../data/phones';
import { DEFAULT_PHONE, isPhoneId, useStudio, validColor } from './store';

/** Read the query string; some sandboxed hosts make location unreadable. */
function readParams(): URLSearchParams | null {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return null;
  }
}

/**
 * Two-way sync between the studio state and the query string:
 *   ?phone=iphone-18-pro&color=silver&case=<encoded url | demo:<id>>
 * Restores on first mount (auto-scanning a case URL) and then mirrors
 * state changes with history.replaceState. Every access is guarded: inside
 * sandboxed iframes the query string / history API may be unavailable.
 */
export function useUrlSync() {
  const restored = useRef(false);

  // Restore once.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const params = readParams();
    if (!params) return;
    const phone = params.get('phone');
    const color = params.get('color');
    const kase = params.get('case');
    const st = useStudio.getState();

    if (isPhoneId(phone)) {
      useStudio.setState({ phoneId: phone, colorId: validColor(phone, color) });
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
      try {
        const { phoneId, colorId, caseUrl, caseDemoId, scan } = useStudio.getState();
        const params = readParams();
        if (!params) return;
        const isDefault = phoneId === DEFAULT_PHONE && colorId === PHONES[DEFAULT_PHONE].colors[0].id;
        // Keep the pending case URL while a restored scan is in flight.
        const kase = caseUrl ?? (caseDemoId ? `demo:${caseDemoId}` : scan.status === 'scanning' && scan.kind === 'url' ? scan.input : null);
        if (!isDefault || kase) {
          params.set('phone', phoneId);
          params.set('color', colorId);
        } else {
          params.delete('phone');
          params.delete('color');
        }
        if (kase) params.set('case', kase);
        else params.delete('case');
        const qs = params.toString();
        const { pathname, search, hash } = window.location;
        const next = `${pathname}${qs ? `?${qs}` : ''}${hash}`;
        if (next !== `${pathname}${search}${hash}`) window.history.replaceState(window.history.state, '', next);
      } catch {
        /* history API unavailable (sandboxed iframe) — state just isn't shareable */
      }
    };
    write();
    return useStudio.subscribe((s, p) => {
      if (
        s.phoneId !== p.phoneId ||
        s.colorId !== p.colorId ||
        s.caseUrl !== p.caseUrl ||
        s.caseDemoId !== p.caseDemoId ||
        s.scan.status !== p.scan.status
      ) {
        write();
      }
    });
  }, []);
}
