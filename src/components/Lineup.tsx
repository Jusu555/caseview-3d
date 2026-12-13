import { PHONES, PHONE_ORDER } from '../data/phones';
import type { PhoneSpec } from '../shared/types';
import { useStudio } from '../state/store';
import { tryModel } from './actions';
import { Reveal } from './Reveal';
import { IconArrowRight } from './Icons';

const SCALE = 1.25; // px per mm for the to-scale figure

function Silhouette({ spec, active }: { spec: PhoneSpec; active: boolean }) {
  const w = spec.widthMm * SCALE;
  const h = spec.heightMm * SCALE;
  const r = spec.cornerRadiusMm * SCALE;
  const c = spec.colors[0];
  return (
    <svg width={w + 2} height={h + 2} viewBox={`-1 -1 ${w + 2} ${h + 2}`} aria-hidden="true" className="sil" data-active={active}>
      <rect width={w} height={h} rx={r} fill={c.hex} className="sil-body" />
      {spec.foldable && <line x1={w / 2} x2={w / 2} y1={3} y2={h - 3} className="sil-fold" />}
      <rect
        x={(spec.camera.x || 0) * SCALE + (spec.camera.kind === 'plateau-full' ? 0 : 0)}
        y={spec.camera.y * SCALE}
        width={spec.camera.width * SCALE}
        height={spec.camera.height * SCALE}
        rx={spec.camera.cornerRadius * SCALE}
        className="sil-cam"
      />
    </svg>
  );
}

export function Lineup() {
  const phoneId = useStudio((s) => s.phoneId);
  return (
    <section id="lineup" className="section section-tint" aria-labelledby="lineup-h">
      <div className="section-inner">
        <Reveal className="section-head-row">
          <div>
            <p className="kicker">The lineup</p>
            <h2 id="lineup-h" className="display-2">
              Six iPhones.
              <br />
              <span className="muted-ink">Every one built to scale.</span>
            </h2>
          </div>
          <p className="section-aside">
            Bodies are modelled from published dimensions. Models expected in 2027 use estimates from their predecessors and are marked as such.
          </p>
        </Reveal>

        <Reveal className="scale-figure" delay={80}>
          {PHONE_ORDER.map((id) => (
            <button key={id} type="button" className="scale-item" onClick={() => tryModel(id)} aria-label={`Try cases on ${PHONES[id].name}`}>
              <Silhouette spec={PHONES[id]} active={id === phoneId} />
              <span>{PHONES[id].name.replace('iPhone ', '')}</span>
            </button>
          ))}
        </Reveal>

        <ul className="lineup">
          {PHONE_ORDER.map((id, i) => {
            const p = PHONES[id];
            const expected = p.status === 'expected';
            return (
              <Reveal as="li" key={id} className="lineup-row" delay={i * 40}>
                <button type="button" className="lineup-btn" onClick={() => tryModel(id)} data-active={id === phoneId}>
                  <span className="lineup-name">
                    <span className="lineup-title">{p.name}</span>
                    <span className={`status status-${p.status}`}>{expected ? 'Expected 2027' : 'Available now'}</span>
                  </span>
                  <span className="lineup-specs">
                    <span>
                      <em>Display</em>
                      {p.foldable ? `${p.foldable.innerDisplayInches}″ open · ${p.displayInches}″ cover` : `${p.displayInches}″`}
                    </span>
                    <span>
                      <em>Size{expected ? ' (est.)' : ''}</em>
                      {p.heightMm} × {p.widthMm} × {p.depthMm} mm
                    </span>
                    <span>
                      <em>Weight</em>
                      {p.weightG ? `${p.weightG} g` : 'TBA'}
                    </span>
                  </span>
                  <span className="lineup-colors" aria-label={`${p.colors.length} colours`}>
                    {p.colors.map((c) => (
                      <span key={c.id} className="lineup-dot" style={{ background: c.hex }} title={c.name} />
                    ))}
                  </span>
                  <span className="lineup-cta">
                    Try on <IconArrowRight size={15} />
                  </span>
                </button>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
