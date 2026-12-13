import { PHONES, PHONE_ORDER } from '../data/phones';
import { useStudio } from '../state/store';
import { CaseForm, UploadInput } from './CaseForm';
import { ViewerStage } from './ViewerStage';
import { RecentRow, StripStatus } from './TryOnStrip';
import { enterStudio, exitStudio } from './actions';
import { IconArrowRight, IconX } from './Icons';

const SHORT: Record<string, string> = {
  'iphone-18-pro': '18 Pro',
  'iphone-18-pro-max': '18 Pro Max',
  'iphone-duo': 'Duo',
  'iphone-18': '18',
  'iphone-18e': '18e',
  'iphone-air-2': 'Air 2',
};

function HeroIntro() {
  return (
    <div className="hero-copy">
      <p className="hero-eyebrow">Virtual case try-on for the iPhone 18 family</p>
      <h1 className="hero-title">
        See the case
        <br /> before you buy&nbsp;it.
      </h1>
      <p className="hero-sub">Paste any phone-case listing and see it fitted on a true-to-size 3D iPhone — from every angle, in seconds.</p>
      <CaseForm variant="hero" />
    </div>
  );
}

function HeroCaption() {
  const phoneId = useStudio((s) => s.phoneId);
  const colorId = useStudio((s) => s.colorId);
  const spec = PHONES[phoneId];
  const color = spec.colors.find((c) => c.id === colorId) ?? spec.colors[0];
  return (
    <div className="hero-caption">
      <span>
        {spec.name} · {color.name}
      </span>
      <button type="button" className="text-link" onClick={() => enterStudio()}>
        Explore in 3D <IconArrowRight size={14} />
      </button>
    </div>
  );
}

function ModelSelector() {
  const phoneId = useStudio((s) => s.phoneId);
  const setPhone = useStudio((s) => s.setPhone);
  return (
    <div className="model-seg" role="radiogroup" aria-label="iPhone model">
      {PHONE_ORDER.map((id) => {
        const p = PHONES[id];
        return (
          <label key={id} className="model-seg-item" data-active={id === phoneId} title={`${p.name}${p.status === 'expected' ? ' — expected 2027' : ''}`}>
            <input type="radio" name="model" value={id} checked={id === phoneId} onChange={() => setPhone(id)} className="sr-only" />
            <span>{SHORT[id]}</span>
            {p.status === 'expected' && <span className="model-seg-mark" aria-label="expected 2027" />}
          </label>
        );
      })}
    </div>
  );
}

function StudioHead() {
  const phoneId = useStudio((s) => s.phoneId);
  const colorId = useStudio((s) => s.colorId);
  const setColor = useStudio((s) => s.setColor);
  const spec = PHONES[phoneId];
  const color = spec.colors.find((c) => c.id === colorId) ?? spec.colors[0];
  const expected = spec.status === 'expected';
  return (
    <div className="studio-head">
      <div className="studio-id">
        <p className="studio-eyebrow">
          Try-on studio
          <span className={`status status-${spec.status}`}>{expected ? 'Expected 2027 · estimated dimensions' : 'Available now'}</span>
        </p>
        <h2 className="studio-name">{spec.name}</h2>
        <div className="studio-colors">
          <div className="dots" role="radiogroup" aria-label="Colour">
            {spec.colors.map((c) => (
              <label key={c.id} className="dot" data-active={c.id === color.id} title={c.name}>
                <input type="radio" name="color" value={c.id} checked={c.id === color.id} onChange={() => setColor(c.id)} className="sr-only" aria-label={c.name} />
                <span style={{ background: `linear-gradient(140deg, ${c.hex} 0%, ${c.hex} 55%, ${c.frameHex ?? c.hex} 100%)` }} />
              </label>
            ))}
          </div>
          <span className="studio-color-name" aria-live="polite">
            {color.name}
          </span>
          <span className="studio-dims">
            {spec.heightMm} × {spec.widthMm} × {spec.depthMm} mm{spec.weightG ? ` · ${spec.weightG} g` : ''}
          </span>
        </div>
      </div>
      <div className="studio-head-side">
        <ModelSelector />
        <button type="button" className="studio-close" onClick={exitStudio} aria-label="Close studio and return to intro">
          <IconX size={16} />
        </button>
      </div>
    </div>
  );
}

export function TryOn() {
  const mode = useStudio((s) => s.mode);
  const studio = mode === 'studio';
  return (
    <section id="try-on" className="tryon" data-mode={mode} aria-label={studio ? 'Try-on studio' : 'Introduction'}>
      <UploadInput />
      <div className="tryon-grid">
        {studio ? <StudioHead /> : <HeroIntro />}
        <div className="tryon-viewer">
          <ViewerStage />
          {!studio && <HeroCaption />}
        </div>
        {studio && (
          <div className="tryon-strip">
            <StripStatus />
            <div className="tryon-strip-form">
              <CaseForm variant="compact" />
            </div>
            <RecentRow />
          </div>
        )}
      </div>
    </section>
  );
}
