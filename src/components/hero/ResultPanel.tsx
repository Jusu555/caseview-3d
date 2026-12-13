import { useState } from 'react';
import { resolveApiUrl } from '../../api/client';
import { PHONES } from '../../data/phones';
import { useStudio } from '../../state/store';
import { CasePreview } from '../CasePreview';
import { featureList, fitCheck, priceText, STYLE_LABELS, storeLabel } from '../caseInfo';
import { IconAlert, IconArrowLeft, IconArrowUpRight, IconCheck, IconChevronDown, IconStar } from '../Icons';

export function ResultPanel() {
  const spec = useStudio((s) => s.caseSpec);
  const phoneId = useStudio((s) => s.phoneId);
  const caseUrl = useStudio((s) => s.caseUrl);
  const uploadPreview = useStudio((s) => s.uploadPreview);
  const scanKind = useStudio((s) => s.scan.kind);
  const log = useStudio((s) => s.scan.log);
  const setPhone = useStudio((s) => s.setPhone);
  const clearCase = useStudio((s) => s.clearCase);
  const [imgFailed, setImgFailed] = useState(false);

  if (!spec) return null;

  const img = spec.source.imageUrls?.[0];
  const thumb = img && !imgFailed ? resolveApiUrl(img) : scanKind === 'upload' && uploadPreview ? uploadPreview : null;
  const price = priceText(spec);
  const fit = fitCheck(spec, phoneId);
  const features = featureList(spec);
  const notes = log.map((l) => l.message).filter(Boolean);
  const store = scanKind === 'upload' ? 'Your photo' : storeLabel(spec);
  const confidence = Math.round((spec.confidence ?? 0) * 100);

  const tryAnother = () => {
    clearCase();
    window.setTimeout(() => document.getElementById('case-url')?.focus(), 60);
  };

  return (
    <article className="result" aria-labelledby="result-title">
      <div className="result-top">
        <div className="result-thumb">
          {thumb ? <img src={thumb} alt="" onError={() => setImgFailed(true)} /> : <CasePreview spec={spec} />}
        </div>
        <p className="result-source">
          <span>{store}</span>
          {price && <span>{price}</span>}
          {typeof spec.source.rating === 'number' && spec.source.rating > 0 && (
            <span className="result-rating" aria-label={`Rated ${spec.source.rating.toFixed(1)} out of 5`}>
              <IconStar size={14} />
              {spec.source.rating.toFixed(1)}
            </span>
          )}
        </p>
      </div>

      <h1 id="result-title" className="result-title" tabIndex={-1}>
        {spec.source.title || 'Your case'}
      </h1>

      <div className="fit" data-kind={fit.kind} role="status">
        {fit.kind === 'fits' ? <IconCheck size={20} /> : <IconAlert size={20} />}
        <span>{fit.label}</span>
        {fit.kind === 'mismatch' && (
          <button type="button" className="btn btn-light btn-sm" onClick={() => setPhone(fit.target)}>
            Switch to {PHONES[fit.target].name.replace('iPhone ', '')}
          </button>
        )}
      </div>

      <dl className="result-specs">
        <div>
          <dt>Style</dt>
          <dd>{STYLE_LABELS[spec.style]}</dd>
        </div>
        <div>
          <dt>Colours</dt>
          <dd className="result-palette">
            {spec.palette.slice(0, 5).map((c) => (
              <span key={c} className="swatch" style={{ background: c }} title={c} />
            ))}
          </dd>
        </div>
        <div className="result-features">
          <dt>Details</dt>
          <dd>
            <ul>
              {features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </dd>
        </div>
      </dl>

      {notes.length > 0 && (
        <details className="result-notes">
          <summary>
            Scan notes
            <span className="result-notes-meta">
              {notes.length} {notes.length === 1 ? 'line' : 'lines'}
              {confidence > 0 && ` · ${confidence}% confidence`}
            </span>
            <IconChevronDown size={18} />
          </summary>
          <ul>
            {notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="result-actions">
        <button id="try-another" type="button" className="btn btn-light" onClick={tryAnother}>
          <IconArrowLeft size={18} />
          Try another case
        </button>
        {caseUrl && (
          <a className="link-inline result-listing" href={caseUrl} target="_blank" rel="noopener noreferrer">
            View the listing
            <IconArrowUpRight size={16} />
          </a>
        )}
      </div>
    </article>
  );
}
