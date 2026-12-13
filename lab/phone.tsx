import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PhoneViewer, { type ViewPreset } from '../src/three/PhoneViewer';
import { PHONES, PHONE_ORDER } from '../src/data/phones';
import type { PhoneModelId } from '../src/shared/types';

/**
 * Dev lab for the 3D phone. Query params:
 *   ?phone=iphone-18-pro&color=silver&view=back&fold=0.5&bg=dark&screen=0&rotate=1&ui=0&smooth=0
 */
const VIEWS: ViewPreset[] = ['front', 'back', 'left', 'right', 'top', 'bottom', 'three-quarter', 'camera-closeup'];

declare global {
  interface Window {
    __phoneReady?: boolean;
    __capture?: string;
  }
}

function Lab() {
  const q = new URLSearchParams(location.search);
  const [phone, setPhone] = useState<PhoneModelId>((q.get('phone') as PhoneModelId) || 'iphone-18-pro');
  const spec = PHONES[phone] ?? PHONES['iphone-18-pro'];
  const [color, setColor] = useState(q.get('color') || spec.colors[0].id);
  const [view, setView] = useState<ViewPreset>((q.get('view') as ViewPreset) || 'three-quarter');
  const [nonce, setNonce] = useState(0);
  const [fold, setFold] = useState(Number(q.get('fold') ?? 0));
  const [bg, setBg] = useState<'light' | 'dark'>((q.get('bg') as 'light' | 'dark') || 'light');
  const [screen, setScreen] = useState(q.get('screen') !== '0');
  const [rotate, setRotate] = useState(q.get('rotate') === '1');
  const [captureNonce, setCaptureNonce] = useState(0);
  const ui = q.get('ui') !== '0';
  const smooth = q.get('smooth') !== '0';

  useEffect(() => {
    if (!spec.colors.some((c) => c.id === color)) setColor(spec.colors[0].id);
  }, [spec, color]);

  useEffect(() => {
    const u = new URLSearchParams(location.search);
    u.set('phone', phone);
    u.set('color', color);
    u.set('view', view);
    u.set('fold', String(fold));
    u.set('bg', bg);
    history.replaceState(null, '', `?${u}`);
  }, [phone, color, view, fold, bg]);

  return (
    <>
      <div className={`bar${ui ? '' : ' hidden'}`}>
        <select value={phone} onChange={(e) => setPhone(e.target.value as PhoneModelId)}>
          {PHONE_ORDER.map((id) => (
            <option key={id} value={id}>{PHONES[id].name}</option>
          ))}
        </select>
        <select value={color} onChange={(e) => setColor(e.target.value)}>
          {spec.colors.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select value={view} onChange={(e) => { setView(e.target.value as ViewPreset); setNonce((n) => n + 1); }}>
          {VIEWS.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
        <button onClick={() => setNonce((n) => n + 1)}>re-view</button>
        <label>fold <input type="range" min={0} max={1} step={0.01} value={fold} onChange={(e) => setFold(Number(e.target.value))} /></label>
        <select value={bg} onChange={(e) => setBg(e.target.value as 'light' | 'dark')}>
          <option value="light">light</option>
          <option value="dark">dark</option>
        </select>
        <label><input type="checkbox" checked={screen} onChange={(e) => setScreen(e.target.checked)} /> screen</label>
        <label><input type="checkbox" checked={rotate} onChange={(e) => setRotate(e.target.checked)} /> rotate</label>
        <button id="capture" onClick={() => setCaptureNonce((n) => n + 1)}>capture</button>
      </div>
      <PhoneViewer
        phoneId={phone}
        colorId={color}
        caseSpec={null}
        showCase={false}
        view={view}
        viewNonce={nonce}
        autoRotate={rotate}
        fold={fold}
        screenOn={screen}
        background={bg}
        smooth={smooth}
        shadows={q.get('shadows') !== '0'}
        onReady={() => { window.__phoneReady = true; }}
        captureNonce={captureNonce}
        onCapture={(url) => {
          window.__capture = url;
          const a = document.createElement('a');
          a.href = url;
          a.download = `${phone}-${color}-${view}.png`;
          if (q.get('download') !== '0') a.click();
        }}
      />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
