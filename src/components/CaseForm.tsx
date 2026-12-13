import { useEffect, useState } from 'react';
import { useStudio } from '../state/store';
import { detectStore, looksLikeUrl, MARKETPLACES, marketplaceMeta, normaliseUrl } from './marketplaces';
import { StoreMark } from './StoreMark';
import { IconArrowRight, IconCheck, IconInfo, IconLink, IconX } from './Icons';
import { morph, openFilePicker, scrollToTryOn } from './actions';

/** Hidden file input + global paste-an-image handler. Mount once. */
export function UploadInput() {
  const scanFromFile = useStudio((s) => s.scanFromFile);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        morph(() => void scanFromFile(file));
        scrollToTryOn();
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [scanFromFile]);

  return (
    <input
      id="case-file"
      type="file"
      accept="image/png,image/jpeg,image/webp,image/avif"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => {
        const file = Array.from(e.target.files ?? []).find((f) => f.type.startsWith('image/'));
        e.target.value = '';
        if (file) {
          morph(() => void scanFromFile(file));
          scrollToTryOn();
        }
      }}
    />
  );
}

export function CaseForm({ variant }: { variant: 'hero' | 'compact' }) {
  const scanFromUrl = useStudio((s) => s.scanFromUrl);
  const scanning = useStudio((s) => s.scan.status === 'scanning');
  const scanInput = useStudio((s) => s.scan.input);
  const caseUrl = useStudio((s) => s.caseUrl);
  const cancelScan = useStudio((s) => s.cancelScan);
  const [value, setValue] = useState(() => scanInput ?? caseUrl ?? '');
  const [touched, setTouched] = useState(false);
  const [over, setOver] = useState(false);
  const scanFromFile = useStudio((s) => s.scanFromFile);

  useEffect(() => {
    const v = scanInput ?? caseUrl;
    if (v) setValue(v);
  }, [scanInput, caseUrl]);

  const store = detectStore(value);
  const meta = store ? marketplaceMeta(store) : null;
  const valid = looksLikeUrl(value);
  const showInvalid = touched && value.trim().length > 0 && !valid;

  const submit = (v = value) => {
    setTouched(true);
    if (!looksLikeUrl(v)) return;
    morph(() => void scanFromUrl(normaliseUrl(v)));
    scrollToTryOn();
  };

  const status = showInvalid ? (
    <>
      <IconInfo size={14} /> Paste the full product link, starting with https://
    </>
  ) : meta && store !== 'generic' ? (
    <>
      <IconCheck size={14} strokeWidth={2.2} /> {meta.name} listing detected
    </>
  ) : store === 'generic' ? (
    <>
      <IconInfo size={14} /> Another store — we’ll read the page’s product data
    </>
  ) : null;

  return (
    <form
      className={`case-form case-form-${variant}`}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
        if (file) {
          morph(() => void scanFromFile(file));
          scrollToTryOn();
        }
      }}
      noValidate
    >
      <label htmlFor="case-url" className={variant === 'hero' ? 'sr-only' : 'case-form-label'}>
        {variant === 'hero' ? 'Phone case listing link' : 'Try another case'}
      </label>
      <div className="url-pill" data-invalid={showInvalid || undefined} data-over={over || undefined}>
        <span className="url-pill-icon" aria-hidden="true">
          {store ? <StoreMark id={store} size="sm" /> : <IconLink size={18} />}
        </span>
        <input
          id="case-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={variant === 'hero' ? 'Paste a phone-case link from any store' : 'Paste a case link'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => setTouched(true)}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text').trim();
            if (looksLikeUrl(text) && !scanning) {
              e.preventDefault();
              setValue(text);
              submit(text);
            }
          }}
          aria-describedby="case-url-status"
          aria-invalid={showInvalid}
        />
        {value && !scanning && (
          <button type="button" className="url-pill-clear" aria-label="Clear link" onClick={() => setValue('')}>
            <IconX size={14} />
          </button>
        )}
        {scanning ? (
          <button type="button" className="btn btn-quiet url-pill-btn" onClick={cancelScan}>
            Cancel
          </button>
        ) : (
          <button type="submit" className="btn btn-primary url-pill-btn" disabled={!value.trim()}>
            Try it on <IconArrowRight size={16} />
          </button>
        )}
      </div>

      <p id="case-url-status" className="case-form-status" aria-live="polite" data-tone={showInvalid ? 'warn' : store && store !== 'generic' ? 'ok' : 'muted'}>
        {status ?? (
          <>
            or{' '}
            <button type="button" className="text-link" onClick={openFilePicker}>
              upload a product photo
            </button>
            {variant === 'hero' && <span className="muted"> — drop or paste works too</span>}
          </>
        )}
      </p>

      {variant === 'hero' && (
        <p className="store-line">
          <span className="store-line-label">Works with</span>
          {MARKETPLACES.map((m, i) => (
            <span key={m.id} className="store-line-name" data-active={store === m.id || undefined}>
              {m.name}
              {i < MARKETPLACES.length - 1 ? <span aria-hidden="true">,</span> : null}
            </span>
          ))}
        </p>
      )}
    </form>
  );
}
