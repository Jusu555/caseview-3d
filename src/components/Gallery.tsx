import { useEffect, useRef } from 'react';
import { useStudio } from '../state/store';
import type { CaseSpec } from '../shared/types';
import { STYLE_LABEL } from './TryOnStrip';
import { marketplaceMeta } from './marketplaces';
import { enterStudio } from './actions';
import { Reveal } from './Reveal';
import { IconArrowRight } from './Icons';

function CaseArt({ spec }: { spec: CaseSpec }) {
  const p = spec.palette.length ? spec.palette : [spec.material.baseColor];
  const tex = spec.textures.back;
  const see = spec.material.opacity < 0.7;
  return (
    <div className="case-art" aria-hidden="true">
      <div
        className="case-art-shell"
        data-see={see || undefined}
        style={{
          background: tex
            ? `center / cover no-repeat url("${tex}"), ${p[0]}`
            : `linear-gradient(155deg, ${p[0]} 0%, ${p[0]} 45%, ${p[1] ?? p[0]} 100%)`,
          borderColor: spec.material.edgeColor ?? 'transparent',
        }}
      >
        <span className="case-art-cam" />
        {spec.features.magsafeRing && <span className="case-art-ring" />}
      </div>
    </div>
  );
}

export function Gallery() {
  const cases = useStudio((s) => s.demoCases);
  const status = useStudio((s) => s.demoStatus);
  const load = useStudio((s) => s.loadDemoCases);
  const apply = useStudio((s) => s.applyDemo);
  const activeId = useStudio((s) => s.caseDemoId);
  const rail = useRef<HTMLUListElement>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const scrollBy = (dir: number) => {
    const el = rail.current;
    if (el) el.scrollBy({ left: dir * Math.min(el.clientWidth * 0.8, 900), behavior: 'smooth' });
  };

  return (
    <section id="cases" className="section" aria-labelledby="cases-h">
      <div className="section-inner">
        <Reveal className="section-head-row">
          <div>
            <p className="kicker">Curated cases</p>
            <h2 id="cases-h" className="display-2">
              No link handy?
              <br />
              <span className="muted-ink">Start with one of ours.</span>
            </h2>
          </div>
          <div className="rail-nav">
            <button type="button" className="round-btn" aria-label="Previous cases" onClick={() => scrollBy(-1)}>
              <IconArrowRight size={18} style={{ transform: 'scaleX(-1)' }} />
            </button>
            <button type="button" className="round-btn" aria-label="More cases" onClick={() => scrollBy(1)}>
              <IconArrowRight size={18} />
            </button>
          </div>
        </Reveal>
      </div>
      <ul ref={rail} className="rail" aria-busy={status === 'loading' || status === 'idle'}>
        {status === 'loading' || status === 'idle'
          ? [0, 1, 2, 3].map((i) => <li key={i} className="tile tile-skeleton" />)
          : cases.map((c, i) => (
              <Reveal as="li" key={c.id} className="tile-wrap" delay={Math.min(i, 5) * 60}>
                <button
                  type="button"
                  className="tile"
                  aria-pressed={activeId === c.id}
                  onClick={() => enterStudio(() => apply(c))}
                >
                  <CaseArt spec={c} />
                  <span className="tile-meta">
                    <span className="tile-title">{c.source.title}</span>
                    <span className="tile-sub">
                      {STYLE_LABEL[c.style] ?? c.style}
                      {c.source.marketplace !== 'generic' ? ` · ${marketplaceMeta(c.source.marketplace).name}` : ''}
                      {c.source.price ? ` · ${c.source.price}` : ''}
                    </span>
                  </span>
                  <span className="tile-cta">
                    Try it on <IconArrowRight size={14} />
                  </span>
                </button>
              </Reveal>
            ))}
      </ul>
    </section>
  );
}
