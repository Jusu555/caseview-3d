import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useStudio } from '../state/store';
import type { CaseSpec } from '../shared/types';
import { CasePreview } from './CasePreview';
import { styleLine } from './caseInfo';
import { IconArrowLeft, IconArrowRight } from './Icons';
import { scrollToStage } from './scroll';

export function CaseStyles() {
  const cases = useStudio((s) => s.demoCases);
  const status = useStudio((s) => s.demoStatus);
  const activeId = useStudio((s) => s.caseDemoId);
  const applyDemo = useStudio((s) => s.applyDemo);
  const trackRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const t = trackRef.current;
    if (!t) return;
    setEdges({ start: t.scrollLeft < 8, end: t.scrollLeft + t.clientWidth > t.scrollWidth - 8 });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, cases.length]);

  const page = (dir: 1 | -1) => {
    const t = trackRef.current;
    if (!t) return;
    const tile = t.querySelector('li');
    const step = tile ? tile.getBoundingClientRect().width + 24 : t.clientWidth * 0.8;
    const n = Math.max(1, Math.floor(t.clientWidth / step));
    t.scrollBy({ left: dir * step * n, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      page(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      page(-1);
    }
  };

  const choose = (c: CaseSpec) => {
    applyDemo(c);
    scrollToStage();
  };

  return (
    <section id="styles" className="section" aria-labelledby="styles-h">
      <div className="container">
        <div className="section-head section-head-split" data-reveal>
          <div>
            <h2 id="styles-h" className="display-2">
              No link handy? Start with a style.
            </h2>
            <p className="lede">
              Eight case types modelled the way we model scanned ones — clear, tinted, frosted, silicone, leather, rugged, printed and chrome. Pick one
              to put it on the phone.
            </p>
          </div>
          <div className="pager" aria-label="Scroll case styles">
            <button type="button" className="pager-btn" onClick={() => page(-1)} disabled={edges.start} aria-label="Previous styles">
              <IconArrowLeft size={20} />
            </button>
            <button type="button" className="pager-btn" onClick={() => page(1)} disabled={edges.end} aria-label="Next styles">
              <IconArrowRight size={20} />
            </button>
          </div>
        </div>
      </div>

      <ul
        ref={trackRef}
        className="gallery"
        onScroll={measure}
        onKeyDown={onKey}
        tabIndex={0}
        aria-label="Case styles. Use the left and right arrow keys to scroll."
        aria-busy={status === 'loading'}
        data-reveal
      >
        {cases.length === 0 &&
          Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="tile tile-skeleton" aria-hidden="true">
              <div className="tile-media" />
            </li>
          ))}
        {cases.map((c) => (
          <li key={c.id} className="tile">
            <button type="button" className="tile-btn" onClick={() => choose(c)} aria-pressed={activeId === c.id}>
              <div className="tile-media">
                <CasePreview spec={c} className="tile-case" />
              </div>
              <div className="tile-caption">
                <span className="tile-name">{c.source.title.replace(/ Case$/, '')}</span>
                <span className="tile-style">{styleLine(c)}</span>
              </div>
              <span className="tile-cta" aria-hidden="true">
                {activeId === c.id ? 'On your phone' : 'Try it on'}
                <IconArrowRight size={16} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      {status === 'error' && (
        <div className="container">
          <p className="muted">The sample cases couldn’t be loaded. Paste a link or upload a photo above instead.</p>
        </div>
      )}
    </section>
  );
}
