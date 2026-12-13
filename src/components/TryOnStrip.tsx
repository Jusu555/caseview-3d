import { useEffect, useRef, useState } from 'react';
import { PHONES } from '../data/phones';
import type { CaseSpec, CaseStyle, PhoneModelId, ScanError, ScanStage } from '../shared/types';
import { useStudio, type HistoryEntry, type ScanLogLine } from '../state/store';
import { marketplaceMeta } from './marketplaces';
import { StoreMark } from './StoreMark';
import { IconAlert, IconArrowRight, IconCheck, IconInfo, IconRefresh, IconStar, IconUpload, IconX } from './Icons';
import { openFilePicker } from './actions';

export const STYLE_LABEL: Record<CaseStyle, string> = {
  clear: 'Clear',
  tinted: 'Tinted clear',
  frosted: 'Frosted',
  solid: 'Solid colour',
  printed: 'Printed artwork',
  leather: 'Leather',
  rugged: 'Rugged armour',
  metallic: 'Metallic',
};

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

const STAGES: { id: Exclude<ScanStage, 'done'>; label: string }[] = [
  { id: 'resolving', label: 'Resolve' },
  { id: 'fetching', label: 'Fetch' },
  { id: 'extracting', label: 'Extract' },
  { id: 'analyzing', label: 'Analyse' },
  { id: 'segmenting', label: 'Isolate' },
  { id: 'fitting', label: 'Fit' },
];
const UPLOAD_STAGES = new Set<ScanStage>(['analyzing', 'segmenting', 'fitting']);

function ScanLog({ log, live = false }: { log: ScanLogLine[]; live?: boolean }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (live && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [log.length, live]);
  if (!log.length) return null;
  return (
    <ol ref={ref} className="scan-log" aria-label="Scan log" aria-live={live ? 'polite' : undefined}>
      {log.map((l) => (
        <li key={l.id}>
          <span className="scan-log-stage">{l.stage === 'info' ? '·' : l.stage}</span>
          <span>{l.message}</span>
        </li>
      ))}
    </ol>
  );
}

function prettyUrl(u: string) {
  try {
    const url = new URL(u);
    const path = url.pathname.length > 30 ? `${url.pathname.slice(0, 28)}…` : url.pathname;
    return `${url.hostname.replace(/^www\./, '')}${path === '/' ? '' : path}`;
  } catch {
    return u;
  }
}

function ScanProgress() {
  const scan = useStudio((s) => s.scan);
  const steps = scan.kind === 'upload' ? STAGES.filter((s) => UPLOAD_STAGES.has(s.id)) : STAGES;
  const current = scan.stage === 'done' ? steps.length : Math.max(0, steps.findIndex((s) => s.id === scan.stage));
  const pct = Math.round(((current + 0.5) / steps.length) * 100);
  return (
    <div className="strip-progress">
      <div className="strip-progress-head">
        <span className="spinner" aria-hidden="true" />
        <div>
          <p className="strip-title">{scan.kind === 'upload' ? 'Reading your photo' : 'Reading the listing'}</p>
          {scan.input && <p className="strip-sub">{prettyUrl(scan.input)}</p>}
        </div>
      </div>
      <ol className="stepper" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Scan progress">
        {steps.map((s, i) => {
          const state = i < current ? 'done' : i === current ? 'active' : 'todo';
          return (
            <li key={s.id} data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
              <span className="step-dot" aria-hidden="true">
                {state === 'done' ? <IconCheck size={10} strokeWidth={2.8} /> : null}
              </span>
              <span className="step-label">{s.label}</span>
            </li>
          );
        })}
      </ol>
      <ScanLog log={scan.log} live />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Error
// ---------------------------------------------------------------------------

const ERR_TITLES: Record<ScanError['code'], string> = {
  invalid_url: 'That doesn’t look like a product link.',
  blocked: 'This store blocked our scanner.',
  not_found: 'We couldn’t find that listing.',
  no_images: 'No usable product photos found.',
  timeout: 'The store took too long to respond.',
  internal: 'Scanning isn’t available right now.',
};
const ERR_HINTS: Record<ScanError['code'], string> = {
  invalid_url: 'Copy the full link from your browser’s address bar or the store app’s Share menu.',
  blocked: 'Some marketplaces block automated visits. Save a product photo from the listing and upload it instead.',
  not_found: 'The listing may have been removed, or the link is region-locked.',
  no_images: 'Upload a clear photo of the case back and we’ll fit it from that.',
  timeout: 'Try again in a moment, or upload a product photo instead.',
  internal: 'Try again in a moment, or upload a product photo instead.',
};

function ScanErrorView() {
  const scan = useStudio((s) => s.scan);
  const retry = useStudio((s) => s.scanFromUrl);
  const dismiss = useStudio((s) => s.dismissScan);
  const err = scan.error;
  if (!err) return null;
  const partialTitle = err.partial?.source?.title;
  return (
    <div className="strip-error" role="alert">
      <span className="strip-error-icon" aria-hidden="true">
        <IconAlert size={18} />
      </span>
      <div className="strip-error-body">
        <p className="strip-title">{ERR_TITLES[err.code] ?? 'Scan failed.'}</p>
        <p className="strip-sub">
          {err.error}
          {partialTitle && (
            <>
              {' '}
              Found <strong>{partialTitle}</strong>.
            </>
          )}
        </p>
        <p className="strip-hint">{err.hint ?? ERR_HINTS[err.code]}</p>
        <div className="strip-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={openFilePicker}>
            <IconUpload size={14} /> Upload a photo
          </button>
          {scan.kind === 'url' && scan.input && err.code !== 'invalid_url' && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => retry(scan.input!)}>
              <IconRefresh size={14} /> Try again
            </button>
          )}
        </div>
      </div>
      <button type="button" className="icon-btn icon-btn-sm" aria-label="Dismiss" onClick={dismiss}>
        <IconX size={14} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

function featureList(spec: CaseSpec): string[] {
  const f = spec.features;
  const out: string[] = [];
  if (f.magsafeRing) out.push('MagSafe');
  out.push(
    {
      open: 'Open camera',
      'raised-lip': `Camera lip${f.cameraLipMm ? ` ${f.cameraLipMm} mm` : ''}`,
      'covered-ring': 'Camera rings',
      slider: 'Camera slider',
    }[f.cameraGuard],
  );
  if (f.screenLipMm > 0) out.push(`Screen lip ${f.screenLipMm} mm`);
  if (f.kickstand) out.push('Kickstand');
  if (f.cornerBumpers) out.push('Air-cushion corners');
  if (f.lanyardHoles) out.push('Lanyard holes');
  out.push(f.buttons === 'covered' ? 'Covered buttons' : 'Button cut-outs');
  return out;
}

function formatPrice(src: CaseSpec['source']) {
  if (!src.price) return null;
  if (src.currency && /^[\d.,\s]+$/.test(src.price)) return `${src.currency} ${src.price}`;
  return src.price;
}

export function CaseThumb({ spec, fallback, className = 'thumb' }: { spec: CaseSpec; fallback?: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  const src = spec.source.imageUrls?.[0] ?? spec.textures.back ?? fallback ?? undefined;
  const palette = spec.palette.length ? spec.palette : [spec.material.baseColor];
  if (src && !broken) {
    return <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  }
  return (
    <span
      className={`${className} thumb-fallback`}
      aria-hidden="true"
      style={{ background: `linear-gradient(150deg, ${palette[0]}, ${palette[1] ?? palette[0]} 70%, ${palette[2] ?? palette[0]})` }}
    >
      <span className="thumb-cam" />
    </span>
  );
}

function FitCheck({ spec }: { spec: CaseSpec }) {
  const phoneId = useStudio((s) => s.phoneId);
  const setPhone = useStudio((s) => s.setPhone);
  const current = PHONES[phoneId];
  const models = spec.compatibleModels;
  if (!models.length) {
    return (
      <p className="fit fit-neutral">
        <IconInfo size={15} /> Model not stated — shown on {current.name}
      </p>
    );
  }
  if (models.includes(phoneId)) {
    return (
      <p className="fit fit-ok">
        <IconCheck size={15} strokeWidth={2.4} /> Fits {current.name}
      </p>
    );
  }
  const target: PhoneModelId = spec.suggestedModel && models.includes(spec.suggestedModel) ? spec.suggestedModel : models[0];
  const names = models.map((m) => PHONES[m]?.name ?? m);
  return (
    <div className="fit fit-warn">
      <p>
        <IconAlert size={15} /> Listing is for {names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(' / ')}
      </p>
      <button type="button" className="text-link text-link-strong" onClick={() => setPhone(target)}>
        Switch to {PHONES[target]?.name ?? target} <IconArrowRight size={13} />
      </button>
    </div>
  );
}

function ResultView() {
  const spec = useStudio((s) => s.caseSpec);
  const log = useStudio((s) => s.scan.log);
  const kind = useStudio((s) => s.scan.kind);
  const uploadPreview = useStudio((s) => s.uploadPreview);
  const caseDemoId = useStudio((s) => s.caseDemoId);
  const clearCase = useStudio((s) => s.clearCase);
  const [copied, setCopied] = useState(false);
  if (!spec) return null;
  const src = spec.source;
  const meta = marketplaceMeta(src.marketplace);
  const price = formatPrice(src);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <article className="strip-result" aria-label={`Fitted case: ${src.title}`}>
      <CaseThumb spec={spec} fallback={kind === 'upload' ? uploadPreview : null} />
      <div className="strip-result-main">
        <p className="strip-kicker">
          {caseDemoId ? 'Curated case' : src.marketplace === 'upload' ? 'Your photo' : meta.name}
          {price && <span className="strip-price">{price}</span>}
          {typeof src.rating === 'number' && (
            <span className="strip-rating" aria-label={`Rated ${src.rating.toFixed(1)} out of 5`}>
              <IconStar size={11} /> {src.rating.toFixed(1)}
            </span>
          )}
        </p>
        <h3 className="strip-result-title" title={src.title}>
          {src.title}
        </h3>
        <p className="strip-details">
          <span>{STYLE_LABEL[spec.style] ?? spec.style}</span>
          <span className="palette" aria-label="Palette">
            {spec.palette.slice(0, 5).map((c) => (
              <span key={c} className="palette-dot" style={{ background: c }} title={c} />
            ))}
          </span>
          <span className="strip-features">{featureList(spec).join(' · ')}</span>
        </p>
      </div>
      <div className="strip-result-side">
        <FitCheck spec={spec} />
        <div className="strip-links">
          {src.url && (
            <a className="text-link" href={src.url} target="_blank" rel="noopener noreferrer nofollow">
              View listing<span className="sr-only"> (opens in new tab)</span>
            </a>
          )}
          {(src.url || caseDemoId) && (
            <button type="button" className="text-link" onClick={share} aria-live="polite">
              {copied ? 'Link copied' : 'Copy share link'}
            </button>
          )}
          <button type="button" className="text-link text-link-muted" onClick={clearCase}>
            Remove
          </button>
        </div>
        {log.length > 0 && (
          <details className="log-details">
            <summary>Scan notes ({log.length})</summary>
            <ScanLog log={log} />
          </details>
        )}
      </div>
    </article>
  );
}

function EmptyView() {
  return (
    <div className="strip-empty">
      <p className="strip-title">No case fitted yet.</p>
      <p className="strip-sub">
        Paste a listing link, upload a photo, or pick one of the{' '}
        <a className="text-link" href="#cases">
          curated cases
        </a>{' '}
        below.
      </p>
    </div>
  );
}

export function StripStatus() {
  const status = useStudio((s) => s.scan.status);
  const hasCase = useStudio((s) => !!s.caseSpec);
  return (
    <div className="strip-status" aria-live="polite">
      {status === 'scanning' ? <ScanProgress /> : status === 'error' ? <ScanErrorView /> : hasCase ? <ResultView /> : <EmptyView />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Recent
// ---------------------------------------------------------------------------

export function RecentRow() {
  const history = useStudio((s) => s.history);
  const remove = useStudio((s) => s.removeHistory);
  const clear = useStudio((s) => s.clearHistory);
  if (!history.length) return null;

  const open = async (e: HistoryEntry) => {
    const st = useStudio.getState();
    if (e.url) return st.scanFromUrl(e.url);
    if (e.demoId) {
      const cases = await st.loadDemoCases();
      const hit = cases.find((c) => c.id === e.demoId);
      if (hit) useStudio.getState().applyDemo(hit);
    }
  };

  return (
    <div className="recent" aria-label="Recent cases">
      <span className="recent-label">Recent</span>
      <ul className="recent-list">
        {history.map((e) => (
          <li key={e.id} className="recent-chip">
            <button type="button" className="recent-open" onClick={() => void open(e)} title={e.url ?? e.title}>
              <span className="recent-dot" style={{ background: e.swatch ?? 'var(--line-strong)' }} aria-hidden="true" />
              {e.marketplace !== 'generic' && <StoreMark id={e.marketplace} size="sm" />}
              <span className="recent-title">{e.title}</span>
            </button>
            <button type="button" className="recent-remove" aria-label={`Remove ${e.title} from recent`} onClick={() => remove(e.id)}>
              <IconX size={11} />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="text-link text-link-muted" onClick={clear}>
        Clear
      </button>
    </div>
  );
}
