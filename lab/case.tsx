import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PhoneViewer, { type ViewPreset } from '../src/three/PhoneViewer';
import { PHONES, PHONE_ORDER } from '../src/data/phones';
import type { CaseSpec, PhoneModelId } from '../src/shared/types';
import { SAMPLE_CASE_IDS, sampleCase, type SampleCaseId } from '../src/three/case/samples';
import { getDemoCases } from '../src/api/demoCases';

/**
 * Case-fitting lab: renders the REAL <PhoneViewer> full-screen with a sample case.
 * Query params:
 *   ?phone=iphone-18-pro&sample=clear-magsafe&view=back&explode=0&fold=0&bg=light|dark|transparent
 *   &page=dark      (body background #111214, for transparent mode)
 *   &demo=<id>      (use a case from src/api/demoCases.ts instead, e.g. demo-marble-swirl)
 *   &upload=1       (synthesise an uploaded-photo spec like src/api/localScan.ts output)
 *   &case=0 (bare phone) &showCase=0 &color=<id> &ui=0 &smooth=0 &rotate=1 &screen=0
 */
const VIEWS: ViewPreset[] = ['front', 'back', 'left', 'right', 'top', 'bottom', 'three-quarter', 'camera-closeup'];
type Bg = 'light' | 'dark' | 'transparent';

declare global {
  interface Window {
    __phoneReady?: boolean;
    __caseReady?: boolean;
  }
}

/** Fake "uploaded photo" spec: back-view PNG at the phone's back aspect, alpha = see-through. */
function uploadSpec(phoneId: PhoneModelId): CaseSpec {
  const phone = PHONES[phoneId];
  const H = 1024;
  const W = Math.round((H * phone.widthMm) / phone.heightMm);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  // diagonal stripes artwork, transparent window in the middle (shows the phone)
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0f766e');
  grad.addColorStop(1, '#1e3a8a');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#fbbf24';
  g.lineWidth = 18;
  for (let i = -H; i < W + H; i += 70) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + H * 0.6, H);
    g.stroke();
  }
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.ellipse(W / 2, H * 0.62, W * 0.3, H * 0.16, 0, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  // orientation marker: top-left of the back view (camera side)
  g.fillStyle = '#ef4444';
  g.fillRect(W * 0.04, H * 0.3, W * 0.22, H * 0.05);
  g.fillStyle = '#ffffff';
  g.font = `800 ${Math.round(W * 0.09)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.fillText('UPLOAD ↑', W / 2, H * 0.92);
  return {
    id: `local-test-${phoneId}`,
    source: { marketplace: 'upload', title: 'Uploaded case photo', imageUrls: [] },
    compatibleModels: [],
    suggestedModel: phoneId,
    style: 'printed',
    material: { baseColor: '#1e3a8a', opacity: 1, transmission: 0, roughness: 0.35, metalness: 0, clearcoat: 0.6 },
    palette: ['#1e3a8a'],
    textures: { back: cv.toDataURL('image/png') },
    features: {
      magsafeRing: false,
      cameraGuard: 'raised-lip',
      wallThicknessMm: 1.3,
      backThicknessMm: 1.2,
      screenLipMm: 0.8,
      cameraLipMm: 0.5,
      buttons: 'covered',
      kickstand: false,
      lanyardHoles: false,
      cornerBumpers: false,
    },
    confidence: 0.6,
    notes: ['Synthetic upload (lab)'],
  };
}

function Lab() {
  const q = new URLSearchParams(location.search);
  const [phone, setPhone] = useState<PhoneModelId>((q.get('phone') as PhoneModelId) || 'iphone-18-pro');
  const spec = PHONES[phone] ?? PHONES['iphone-18-pro'];
  const [color, setColor] = useState(q.get('color') || spec.colors[0].id);
  const [sample, setSample] = useState<SampleCaseId>((q.get('sample') as SampleCaseId) || 'clear-magsafe');
  const [view, setView] = useState<ViewPreset>((q.get('view') as ViewPreset) || 'three-quarter');
  const [nonce, setNonce] = useState(0);
  const [explode, setExplode] = useState(Number(q.get('explode') ?? 0));
  const [fold, setFold] = useState(Number(q.get('fold') ?? 0));
  const [bg, setBg] = useState<Bg>((q.get('bg') as Bg) || 'light');
  const [showCase, setShowCase] = useState(q.get('showCase') !== '0');
  const [rotate, setRotate] = useState(q.get('rotate') === '1');
  const [demos, setDemos] = useState<CaseSpec[] | null>(null);
  const demoId = q.get('demo');
  const upload = q.get('upload') === '1';
  const noCase = q.get('case') === '0';
  const ui = q.get('ui') !== '0';
  const smooth = q.get('smooth') !== '0';

  useEffect(() => {
    if (demoId) getDemoCases().then(setDemos);
  }, [demoId]);

  useEffect(() => {
    if (!spec.colors.some((c) => c.id === color)) setColor(spec.colors[0].id);
  }, [spec, color]);

  useEffect(() => {
    const page = q.get('page') === 'dark' || bg === 'transparent' ? '#111214' : '';
    document.body.style.background = page;
    document.getElementById('root')!.style.background = page;
  }, [bg]); // eslint-disable-line react-hooks/exhaustive-deps

  const caseSpec = useMemo<CaseSpec | null>(() => {
    if (noCase) return null;
    if (upload) return uploadSpec(phone);
    if (demoId) return demos?.find((d) => d.id === demoId || d.id === `demo-${demoId}`) ?? null;
    return sampleCase(sample, spec);
  }, [noCase, upload, demoId, demos, sample, spec, phone]);

  useEffect(() => {
    const u = new URLSearchParams(location.search);
    u.set('phone', phone);
    u.set('sample', sample);
    u.set('view', view);
    u.set('explode', String(explode));
    u.set('fold', String(fold));
    u.set('bg', bg);
    history.replaceState(null, '', `?${u}`);
  }, [phone, sample, view, explode, fold, bg]);

  return (
    <>
      <div id="nav" style={{ display: ui ? 'flex' : 'none', background: 'rgba(255,255,255,0.85)', padding: 6, borderRadius: 8 }}>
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
        <select value={sample} onChange={(e) => setSample(e.target.value as SampleCaseId)}>
          {SAMPLE_CASE_IDS.map((id) => (
            <option key={id} value={id}>{id}</option>
          ))}
        </select>
        <select value={view} onChange={(e) => { setView(e.target.value as ViewPreset); setNonce((n) => n + 1); }}>
          {VIEWS.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
        <label>explode <input type="range" min={0} max={1} step={0.01} value={explode} onChange={(e) => setExplode(Number(e.target.value))} /></label>
        {spec.foldable && (
          <label>fold <input type="range" min={0} max={1} step={0.01} value={fold} onChange={(e) => setFold(Number(e.target.value))} /></label>
        )}
        <select value={bg} onChange={(e) => setBg(e.target.value as Bg)}>
          <option value="light">light</option>
          <option value="dark">dark</option>
          <option value="transparent">transparent</option>
        </select>
        <label><input type="checkbox" checked={showCase} onChange={(e) => setShowCase(e.target.checked)} /> case</label>
        <label><input type="checkbox" checked={rotate} onChange={(e) => setRotate(e.target.checked)} /> rotate</label>
      </div>
      <PhoneViewer
        phoneId={phone}
        colorId={color}
        caseSpec={caseSpec}
        showCase={showCase}
        view={view}
        viewNonce={nonce}
        autoRotate={rotate}
        explode={explode}
        fold={fold}
        screenOn={q.get('screen') !== '0'}
        background={bg}
        smooth={smooth}
        onReady={() => {
          window.__phoneReady = true;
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
