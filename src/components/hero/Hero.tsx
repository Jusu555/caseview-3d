import { useEffect, useState, type DragEvent } from 'react';
import { useStudio } from '../../state/store';
import type { ViewPreset } from '../../three/PhoneViewer';
import { CaseLinkForm } from './CaseLinkForm';
import { ResultPanel } from './ResultPanel';
import { Stage } from './Stage';
import { ModelSwitcher } from './ModelSwitcher';

const KEY_VIEWS: Record<string, ViewPreset> = {
  '1': 'front',
  '2': 'back',
  '3': 'left',
  '4': 'three-quarter',
  '5': 'camera-closeup',
};

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/** Keyboard: 1–5 camera views, C case on/off, R auto-rotate. */
function useStageShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const st = useStudio.getState();
      const v = KEY_VIEWS[e.key];
      if (v) {
        st.setView(v);
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'c' && st.caseSpec) st.toggleCase();
      else if (k === 'r') st.setAutoRotate(!st.autoRotate);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function Hero() {
  const hasCase = useStudio((s) => !!s.caseSpec);
  const scanStatus = useStudio((s) => s.scan.status);
  const scanFromFile = useStudio((s) => s.scanFromFile);
  const [dragging, setDragging] = useState(false);
  useStageShortcuts();

  // Try-on mode once a case is fitted; a new scan (or its error) returns to the link form.
  const mode = hasCase && scanStatus !== 'scanning' && scanStatus !== 'error' ? 'tryon' : 'intro';

  const onDragOver = (e: DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dragging) setDragging(true);
  };
  const onDragLeave = (e: DragEvent) => {
    if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
    if (file) void scanFromFile(file);
  };

  return (
    <section
      id="try-on"
      className="hero band-dark"
      data-mode={mode}
      aria-label="Try a case on"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="hero-grid">
        {mode === 'intro' ? (
          <>
            <div className="hero-head hero-swap" key="head">
              <h1 className="display-1">See the case on your iPhone before you buy it.</h1>
              <p className="hero-sub">
                Paste a link to any phone case and we fit it onto a true-to-size 3D iPhone 18 you can turn to any angle.
              </p>
            </div>
            <div className="hero-form hero-swap" key="form">
              <CaseLinkForm />
            </div>
          </>
        ) : (
          <div className="hero-result hero-swap" key="result">
            <ResultPanel />
          </div>
        )}
        <div className="hero-stage">
          <Stage mode={mode} />
          <ModelSwitcher />
        </div>
      </div>
      <input
        id="case-file"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void scanFromFile(file);
          e.target.value = '';
        }}
      />
      {dragging && (
        <div className="hero-drop" aria-hidden="true">
          <p>Drop the photo to scan the case</p>
        </div>
      )}
    </section>
  );
}
