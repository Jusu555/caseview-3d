import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { PHONES } from '../data/phones';
import { useStudio } from '../state/store';
import { ControlBar } from './ControlBar';
import { ShortcutsPopover } from './ShortcutsPopover';
import { VIEWS } from './views';
import { IconAlert } from './Icons';

const PhoneViewer = lazy(() => import('../three/PhoneViewer'));

class ViewerBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error('[CaseView] 3D viewer crashed:', err);
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="viewer-fallback" role="alert">
          <IconAlert size={22} />
          <p className="viewer-fallback-title">The 3D view couldn’t start</p>
          <p className="viewer-fallback-sub">Your browser may have WebGL disabled. Try another browser or enable hardware acceleration.</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => this.setState({ failed: false })}>
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ViewerSkeleton() {
  const phoneId = useStudio((s) => s.phoneId);
  const spec = PHONES[phoneId];
  return (
    <div className="viewer-skeleton" role="status" aria-label="Loading 3D view">
      <div
        className="skeleton-phone"
        style={{
          aspectRatio: String(spec.widthMm / spec.heightMm),
          borderRadius: `${(spec.cornerRadiusMm / spec.widthMm) * 100}% / ${(spec.cornerRadiusMm / spec.heightMm) * 100}%`,
        }}
      >
        <span className="skeleton-shine" />
      </div>
    </div>
  );
}

const isTypingTarget = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
};

export function ViewerStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const s = useStudio(
    useShallow((st) => ({
      mode: st.mode,
      phoneId: st.phoneId,
      colorId: st.colorId,
      caseSpec: st.caseSpec,
      showCase: st.showCase,
      view: st.view,
      viewNonce: st.viewNonce,
      autoRotate: st.autoRotate,
      explode: st.explode,
      fold: st.fold,
      screenOn: st.screenOn,
      background: st.background,
      captureNonce: st.captureNonce,
      hasInteracted: st.hasInteracted,
      markInteracted: st.markInteracted,
    })),
  );
  const studio = s.mode === 'studio';
  const spec = PHONES[s.phoneId];
  const color = spec.colors.find((c) => c.id === s.colorId) ?? spec.colors[0];
  const [fullscreen, setFullscreen] = useState(false);
  const [coarse, setCoarse] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    setCoarse(mq.matches);
    const on = () => setCoarse(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    const on = () => setFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void el.requestFullscreen?.().catch(() => {});
  }, []);

  // Keyboard shortcuts (studio only).
  useEffect(() => {
    if (!studio) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      const st = useStudio.getState();
      const view = VIEWS.find((v) => v.key === e.key);
      if (view) {
        st.setView(view.id);
        st.markInteracted();
        return;
      }
      switch (e.key.toLowerCase()) {
        case 'c':
          if (st.caseSpec) st.toggleCase();
          break;
        case 'r':
          st.setAutoRotate(!st.autoRotate);
          break;
        case 'f':
          toggleFullscreen();
          break;
        case '?':
          st.setShortcutsOpen(!st.shortcutsOpen);
          break;
        case 'escape':
          if (st.shortcutsOpen) st.setShortcutsOpen(false);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studio, toggleFullscreen]);

  const onCapture = useCallback(
    (dataUrl: string) => {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `caseview-${s.phoneId}-${s.colorId}${s.caseSpec && s.showCase ? '-with-case' : ''}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    },
    [s.phoneId, s.colorId, s.caseSpec, s.showCase],
  );

  return (
    <div
      ref={stageRef}
      className="stage"
      data-bg={s.background}
      data-fullscreen={fullscreen}
      onPointerDown={s.markInteracted}
      onWheel={s.markInteracted}
    >
      <div
        className="stage-canvas"
        role="region"
        aria-roledescription="3D viewer"
        aria-label={`3D model of ${spec.name} in ${color.name}${s.caseSpec && s.showCase ? ' with case fitted' : ''}. Drag to rotate.`}
      >
        <ViewerBoundary>
          <Suspense fallback={<ViewerSkeleton />}>
            <PhoneViewer
              phoneId={s.phoneId}
              colorId={s.colorId}
              caseSpec={s.caseSpec}
              showCase={s.showCase}
              view={s.view}
              viewNonce={s.viewNonce}
              autoRotate={studio ? s.autoRotate : true}
              explode={s.explode}
              fold={s.phoneId === 'iphone-duo' ? s.fold : 0}
              screenOn={s.screenOn}
              background={s.background}
              captureNonce={s.captureNonce}
              onCapture={onCapture}
              className="phone-viewer"
            />
          </Suspense>
        </ViewerBoundary>
      </div>

      {studio && (
        <>
          <p className="stage-hint" data-hidden={s.hasInteracted} aria-hidden="true">
            {coarse ? 'Drag to rotate · Pinch to zoom' : 'Drag to rotate · Scroll to zoom'}
          </p>
          <ControlBar fullscreen={fullscreen} onToggleFullscreen={toggleFullscreen} />
          <ShortcutsPopover />
        </>
      )}
    </div>
  );
}
