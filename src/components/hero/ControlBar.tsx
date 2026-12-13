import { useStudio } from '../../state/store';
import type { ViewPreset } from '../../three/PhoneViewer';
import { IconCase, IconDownload, IconRotate } from '../Icons';

const VIEWS: { id: ViewPreset; label: string; key: string }[] = [
  { id: 'front', label: 'Front', key: '1' },
  { id: 'back', label: 'Back', key: '2' },
  { id: 'left', label: 'Side', key: '3' },
  { id: 'three-quarter', label: '3/4', key: '4' },
  { id: 'camera-closeup', label: 'Camera', key: '5' },
];

export function ControlBar() {
  const view = useStudio((s) => s.view);
  const autoRotate = useStudio((s) => s.autoRotate);
  const hasCase = useStudio((s) => !!s.caseSpec);
  const showCase = useStudio((s) => s.showCase);
  const explode = useStudio((s) => s.explode);
  const fold = useStudio((s) => s.fold);
  const isDuo = useStudio((s) => s.phoneId === 'iphone-duo');
  const st = useStudio.getState();

  return (
    <div className="stage-controls">
      <div className="controlbar controlbar-sub" role="toolbar" aria-label="Case and phone controls">
        {hasCase && (
          <label className="cb-range" title="Pull the case away from the phone">
            <span>Explode</span>
            <input type="range" min={0} max={1} step={0.01} value={explode} onChange={(e) => st.setExplode(Number(e.target.value))} />
          </label>
        )}
        {isDuo && (
          <label className="cb-range" title="Open and close iPhone Duo">
            <span>Fold</span>
            <input type="range" min={0} max={1} step={0.01} value={fold} onChange={(e) => st.setFold(Number(e.target.value))} />
          </label>
        )}
        {(hasCase || isDuo) && <span className="cb-sep" aria-hidden="true" />}
        {hasCase && (
          <button type="button" className="cb-btn cb-icon" aria-pressed={showCase} title="Case on/off (C)" onClick={() => st.toggleCase()}>
            <IconCase size={18} />
            <span>Case</span>
          </button>
        )}
        <button
          type="button"
          className="cb-btn cb-square"
          aria-pressed={autoRotate}
          aria-label="Auto-rotate"
          title="Auto-rotate (R)"
          onClick={() => st.setAutoRotate(!autoRotate)}
        >
          <IconRotate size={19} />
        </button>
        <button type="button" className="cb-btn cb-square" aria-label="Save image" title="Save this view as an image" onClick={() => st.requestCapture()}>
          <IconDownload size={19} />
        </button>
      </div>
      <div className="controlbar" role="toolbar" aria-label="Camera view">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className="cb-btn"
            aria-pressed={!autoRotate && view === v.id}
            title={`${v.label} view (${v.key})`}
            onClick={() => st.setView(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
}
