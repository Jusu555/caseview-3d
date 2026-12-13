import { useMemo, useRef, useState, type FormEvent } from 'react';
import { detectMarketplace, isLikelyProductUrl, MARKETPLACE_LABELS } from '../../api/client';
import { isServerUnavailable, useStudio } from '../../state/store';
import { STAGE_LABELS, STAGE_ORDER, STORE_NAMES } from '../caseInfo';
import { IconAlert, IconArrowRight, IconUpload } from '../Icons';
import { openFilePicker } from '../scroll';

export function CaseLinkForm() {
  const scan = useStudio((s) => s.scan);
  const history = useStudio((s) => s.history);
  const scanFromUrl = useStudio((s) => s.scanFromUrl);
  const cancelScan = useStudio((s) => s.cancelScan);
  const dismissScan = useStudio((s) => s.dismissScan);
  const [value, setValue] = useState(() => (scan.kind === 'url' && scan.input ? scan.input : ''));
  const [hint, setHint] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scanning = scan.status === 'scanning';
  const shown = scanning && scan.kind === 'url' && scan.input ? scan.input : scanning && scan.kind === 'upload' ? `Photo: ${scan.input ?? 'upload'}` : value;

  const store = useMemo(() => {
    const src = scanning && scan.kind === 'url' ? scan.input ?? '' : value;
    if (!src.trim() || !isLikelyProductUrl(src)) return null;
    const m = detectMarketplace(src);
    return m && m !== 'generic' ? MARKETPLACE_LABELS[m] : null;
  }, [value, scanning, scan.kind, scan.input]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (scanning) return;
    const v = value.trim();
    if (!v) {
      setHint('Paste a link to a phone case first.');
      inputRef.current?.focus();
      return;
    }
    if (!isLikelyProductUrl(v)) {
      setHint('That doesn’t look like a product link. Copy the address from the store’s product page.');
      inputRef.current?.focus();
      return;
    }
    setHint(null);
    void scanFromUrl(v);
  };

  const recent = history.filter((h) => h.url).slice(0, 2);

  return (
    <div className="cta">
      <form className="cta-form" onSubmit={submit} noValidate role="search" aria-label="Try a case on">
        <label htmlFor="case-url" className="sr-only">
          Link to a phone case
        </label>
        <div className="cta-field" data-busy={scanning}>
          <input
            ref={inputRef}
            id="case-url"
            name="url"
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Paste a link to a case"
            value={shown}
            readOnly={scanning}
            aria-describedby="cta-status"
            aria-invalid={!!hint}
            onChange={(e) => {
              setValue(e.target.value);
              if (hint) setHint(null);
              if (scan.status === 'error') dismissScan();
            }}
          />
          {store && (
            <span className="cta-store" aria-label={`Store detected: ${store}`}>
              {store}
            </span>
          )}
          {scanning ? (
            <button type="button" className="btn btn-ghost-dark cta-btn" onClick={cancelScan}>
              Cancel
            </button>
          ) : (
            <button type="submit" className="btn btn-accent cta-btn">
              Try it on
              <IconArrowRight size={18} />
            </button>
          )}
        </div>
      </form>

      <div id="cta-status" className="cta-status" aria-live="polite">
        {scanning && <ScanProgress />}
        {!scanning && hint && (
          <p className="cta-hint">
            <IconAlert size={18} /> {hint}
          </p>
        )}
        {!scanning && scan.status === 'error' && scan.error && <ScanProblem />}
      </div>

      {!scanning && scan.status !== 'error' && (
        <>
          <button type="button" className="link-quiet" onClick={openFilePicker}>
            <IconUpload size={18} />
            or upload a photo of the case
          </button>
          <p className="cta-stores">Works with {STORE_NAMES.slice(0, -1).join(', ')} and {STORE_NAMES[STORE_NAMES.length - 1]}.</p>
          {recent.length > 0 && (
            <p className="cta-recent">
              Recently tried:{' '}
              {recent.map((h, i) => (
                <span key={h.id}>
                  {i > 0 && ', '}
                  <button type="button" className="link-inline" onClick={() => h.url && void scanFromUrl(h.url)}>
                    {h.title.length > 38 ? `${h.title.slice(0, 36)}…` : h.title}
                  </button>
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function ScanProgress() {
  const scan = useStudio((s) => s.scan);
  const stage = scan.stage ?? 'resolving';
  const idx = Math.max(0, STAGE_ORDER.indexOf(stage));
  const pct = Math.round(((idx + 0.6) / STAGE_ORDER.length) * 100);
  const last = [...scan.log].reverse().find((l) => l.message)?.message;
  return (
    <div className="scan-progress">
      <div className="scan-track" role="progressbar" aria-label="Scan progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span className="scan-fill" style={{ width: `${pct}%` }} />
      </div>
      <p className="scan-stage">{STAGE_LABELS[stage]}…</p>
      {last && <p className="scan-log">{last}</p>}
    </div>
  );
}

function ScanProblem() {
  const error = useStudio((s) => s.scan.error)!;
  const offline = isServerUnavailable(error);
  const blocked = error.code === 'blocked';
  const title = offline
    ? 'Link scanning needs the CaseView server — upload a photo of the case instead.'
    : blocked
      ? 'This store blocked our scanner for that listing — upload a photo of the case instead.'
      : error.error;
  const detail = offline ? 'Your photo is analysed right here in your browser.' : blocked ? null : error.hint;
  return (
    <div className="scan-problem" role="alert">
      <IconAlert size={20} />
      <div>
        <p className="scan-problem-title">{title}</p>
        {detail && <p className="scan-problem-hint">{detail}</p>}
        <div className="scan-problem-actions">
          <button type="button" className="btn btn-light btn-sm" onClick={openFilePicker}>
            <IconUpload size={18} />
            Upload a photo
          </button>
          <a href="#styles" className="link-inline">
            or try a ready-made case
          </a>
        </div>
      </div>
    </div>
  );
}
