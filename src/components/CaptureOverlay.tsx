import { useEffect, useRef } from 'react';
import { useStudio } from '../state/store';
import { IconCheck, IconClose } from './Icons';

/**
 * After "Save image": a short confirmation when the download started, or — where downloads
 * are blocked (sandboxed frames) — the image itself in a dialog so it can be saved by hand.
 */
export function CaptureOverlay() {
  const capture = useStudio((s) => s.capture);
  const setCapture = useStudio((s) => s.setCapture);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!capture) return;
    if (!capture.overlay) {
      const t = window.setTimeout(() => setCapture(null), 3200);
      return () => window.clearTimeout(t);
    }
    returnFocus.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCapture(null);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      returnFocus.current?.focus?.();
    };
  }, [capture, setCapture]);

  if (!capture) return null;

  if (!capture.overlay) {
    return (
      <div className="toast" role="status">
        <IconCheck size={18} /> Image saved to your downloads
      </div>
    );
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="capture-h" onClick={() => setCapture(null)}>
      <div className="overlay-card" onClick={(e) => e.stopPropagation()}>
        <div className="overlay-head">
          <h2 id="capture-h">Your image</h2>
          <button ref={closeRef} type="button" className="icon-btn" aria-label="Close" onClick={() => setCapture(null)}>
            <IconClose size={22} />
          </button>
        </div>
        <div className="overlay-img">
          <img src={capture.dataUrl} alt="Saved view of the phone and case" />
        </div>
        <div className="overlay-foot">
          <p>Right-click the image (or press and hold on a phone) to save it.</p>
          <a className="btn btn-accent btn-sm" href={capture.dataUrl} download="caseview.png">
            Download PNG
          </a>
        </div>
      </div>
    </div>
  );
}
