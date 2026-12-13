import { lazy, Suspense, useCallback, useState } from 'react';
import { useStudio } from '../../state/store';
import { PHONES } from '../../data/phones';
import { ControlBar } from './ControlBar';

const PhoneViewer = lazy(() => import('../../three/PhoneViewer'));

function inFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** Try a direct download; inside frames (where downloads are often blocked) show the image instead. */
function deliverCapture(dataUrl: string, name: string) {
  const setCapture = useStudio.getState().setCapture;
  if (inFrame()) {
    setCapture({ dataUrl, overlay: true });
    return;
  }
  try {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setCapture({ dataUrl, overlay: false });
  } catch {
    setCapture({ dataUrl, overlay: true });
  }
}

export function Stage({ mode }: { mode: 'intro' | 'tryon' }) {
  const phoneId = useStudio((s) => s.phoneId);
  const colorId = useStudio((s) => s.colorId);
  const caseSpec = useStudio((s) => s.caseSpec);
  const showCase = useStudio((s) => s.showCase);
  const view = useStudio((s) => s.view);
  const viewNonce = useStudio((s) => s.viewNonce);
  const autoRotate = useStudio((s) => s.autoRotate);
  const explode = useStudio((s) => s.explode);
  const fold = useStudio((s) => s.fold);
  const captureNonce = useStudio((s) => s.captureNonce);
  const [ready, setReady] = useState(false);

  const onReady = useCallback(() => setReady(true), []);
  const onCapture = useCallback((dataUrl: string) => {
    const st = useStudio.getState();
    const slug = PHONES[st.phoneId].name.toLowerCase().replace(/\s+/g, '-');
    deliverCapture(dataUrl, `caseview-${slug}.png`);
  }, []);

  const spec = PHONES[phoneId];
  const color = spec.colors.find((c) => c.id === colorId) ?? spec.colors[0];
  const label = `3D model of ${spec.name} in ${color.name}${caseSpec && showCase ? ` wearing the ${caseSpec.source.title}` : ''}. Drag to rotate.`;

  return (
    <div className="stage" data-ready={ready}>
      <div className="stage-canvas" role="img" aria-label={label}>
        <Suspense fallback={null}>
          <PhoneViewer
            phoneId={phoneId}
            colorId={colorId}
            caseSpec={caseSpec}
            showCase={showCase}
            view={view}
            viewNonce={viewNonce}
            autoRotate={autoRotate}
            explode={explode}
            fold={fold}
            screenOn
            background="transparent"
            className="viewer"
            captureNonce={captureNonce}
            onCapture={onCapture}
            onReady={onReady}
          />
        </Suspense>
        {/* On touch screens, let the page scroll over the intro phone; rotation unlocks in try-on mode. */}
        {mode === 'intro' && <div className="stage-scrollguard" aria-hidden="true" />}
      </div>
      {!ready && (
        <div className="stage-loading" aria-hidden="true">
          <span />
        </div>
      )}
      {mode === 'intro' ? (
        <p className="stage-hint" aria-hidden="true">
          Drag to turn it around
        </p>
      ) : (
        <ControlBar />
      )}
    </div>
  );
}
