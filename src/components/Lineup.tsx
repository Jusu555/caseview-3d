import type { CSSProperties } from 'react';
import { PHONES, PHONE_ORDER } from '../data/phones';
import type { PhoneSpec } from '../shared/types';
import { useStudio } from '../state/store';
import { selectModel } from './scroll';

const MAX_H = Math.max(...PHONE_ORDER.map((id) => PHONES[id].heightMm));

/** Front-view line drawing, authored in millimetres so every phone shares one scale. */
function Outline({ spec }: { spec: PhoneSpec }) {
  const { widthMm: w, heightMm: h, cornerRadiusMm: r, bezelMm: b, dynamicIsland: di } = spec;
  const pad = 2;
  const btnW = 0.9;
  return (
    <svg
      className="outline"
      viewBox={`${-pad} 0 ${w + pad * 2} ${h}`}
      style={{ '--w': w + pad * 2, '--h': h } as CSSProperties}
      aria-hidden="true"
      focusable="false"
    >
      <rect x={0} y={0} width={w} height={h} rx={r} className="ol-body" />
      <rect x={b + 0.8} y={b + 0.8} width={w - (b + 0.8) * 2} height={h - (b + 0.8) * 2} rx={Math.max(2, r - b - 0.8)} className="ol-screen" />
      <rect x={(w - di.width) / 2} y={di.fromTop} width={di.width} height={di.height} rx={di.height / 2} className="ol-island" />
      {spec.buttons.map((bt, i) => (
        <rect
          key={i}
          x={bt.side === 'left' ? -btnW - 0.4 : w + 0.4}
          y={bt.fromTop}
          width={btnW}
          height={bt.length}
          rx={btnW / 2}
          className={bt.flush ? 'ol-btn ol-btn-flush' : 'ol-btn'}
        />
      ))}
    </svg>
  );
}

const fmt = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

export function Lineup() {
  const phoneId = useStudio((s) => s.phoneId);

  return (
    <section id="lineup" className="section section-alt" aria-labelledby="lineup-h">
      <div className="container">
        <div className="section-head" data-reveal>
          <h2 id="lineup-h" className="display-2">
            The whole iPhone 18 family, drawn to scale.
          </h2>
          <p className="lede">
            Every model is built from its published dimensions, so a case sits on the phone the way it will in your hand. Models due in 2027 use careful
            estimates from the phones they replace, and we say so.
          </p>
        </div>

        <ul className="lineup" data-reveal style={{ '--max-h': MAX_H } as CSSProperties}>
          {PHONE_ORDER.map((id) => {
            const p = PHONES[id];
            const active = id === phoneId;
            return (
              <li key={id}>
                <button type="button" className="lineup-item" aria-pressed={active} onClick={() => selectModel(id)}>
                  <span className="lineup-figure">
                    <Outline spec={p} />
                  </span>
                  <span className="lineup-name">{p.name}</span>
                  <span className="lineup-status" data-status={p.status}>
                    {p.status === 'available' ? 'Available' : 'Expected 2027 · estimated'}
                  </span>
                  <span className="lineup-spec">
                    {p.foldable ? `${p.displayInches}″ cover · ${p.foldable.innerDisplayInches}″ inside` : `${p.displayInches}″ display`}
                  </span>
                  <span className="lineup-spec">
                    {fmt(p.heightMm)} × {fmt(p.widthMm)} × {p.depthMm} mm
                  </span>
                  <span className="lineup-spec">{p.weightG ? `${p.weightG} g` : 'Weight not announced'}</span>
                  {p.foldable && <span className="lineup-spec lineup-note">Shown closed · opens to {p.foldable.openWidthMm} mm wide</span>}
                  <span className="lineup-cta">{active ? 'On the stage' : 'Show this model'}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <figure className="heights" data-reveal>
          <figcaption>
            <span className="heights-title">Height, closed</span>
            <span className="muted">millimetres · estimates marked *</span>
          </figcaption>
          <ul>
            {PHONE_ORDER.map((id) => {
              const p = PHONES[id];
              return (
                <li key={id} data-active={id === phoneId} title={`${p.name}: ${fmt(p.heightMm)} mm`}>
                  <span className="heights-label">{p.name}</span>
                  <span className="heights-track">
                    <span className="heights-bar" style={{ width: `${(p.heightMm / MAX_H) * 100}%` }} />
                  </span>
                  <span className="heights-value">
                    {fmt(p.heightMm)}
                    {p.status === 'expected' ? '*' : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        </figure>
      </div>
    </section>
  );
}
