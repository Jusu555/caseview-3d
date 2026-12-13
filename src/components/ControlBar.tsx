import type { CSSProperties, ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStudio } from '../state/store';
import { VIEWS } from './views';
import { focusCaseInput } from './actions';
import { IconCollapse, IconContrast, IconDownload, IconExpand, IconKeyboard, IconOrbit, IconScreen } from './Icons';

function Slider({ label, value, onChange, disabled, valueText }: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean; valueText: string }) {
  return (
    <label className="cb-slider" data-disabled={disabled || undefined}>
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(value * 100)}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        aria-valuetext={valueText}
        style={{ '--fill': `${value * 100}%` } as CSSProperties}
      />
    </label>
  );
}

function IconToggle({ label, pressed, onClick, children, className }: { label: string; pressed?: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" className={`cb-icon ${className ?? ''}`} aria-pressed={pressed} aria-label={label} data-tip={label} onClick={onClick}>
      {children}
    </button>
  );
}

export function ControlBar({ fullscreen, onToggleFullscreen }: { fullscreen: boolean; onToggleFullscreen: () => void }) {
  const s = useStudio(
    useShallow((st) => ({
      phoneId: st.phoneId,
      hasCase: !!st.caseSpec,
      showCase: st.showCase,
      view: st.view,
      autoRotate: st.autoRotate,
      explode: st.explode,
      fold: st.fold,
      screenOn: st.screenOn,
      background: st.background,
      shortcutsOpen: st.shortcutsOpen,
    })),
  );
  const a = useStudio.getState();
  const isDuo = s.phoneId === 'iphone-duo';

  return (
    <div className="control-bar" role="toolbar" aria-label="Viewer controls">
      <div className="cb-group cb-views" role="group" aria-label="Camera views">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className="cb-view"
            aria-pressed={s.view === v.id}
            aria-label={`${v.long} (${v.key})`}
            onClick={() => {
              a.setView(v.id);
              a.markInteracted();
            }}
          >
            {v.label}
          </button>
        ))}
      </div>

      <span className="cb-sep" aria-hidden="true" />

      <div className="cb-group">
        {s.hasCase ? (
          <button type="button" className="cb-switch" aria-pressed={s.showCase} onClick={() => a.setShowCase(!s.showCase)} title="Case on / off (C)">
            <span className="cb-switch-track" aria-hidden="true">
              <span className="cb-switch-thumb" />
            </span>
            Case
          </button>
        ) : (
          <button type="button" className="cb-text" onClick={focusCaseInput}>
            Add a case
          </button>
        )}
        {s.hasCase && (
          <Slider
            label="Explode"
            value={s.explode}
            disabled={!s.showCase}
            onChange={a.setExplode}
            valueText={s.explode < 0.02 ? 'Case fitted' : `Case pulled away ${Math.round(s.explode * 100)}%`}
          />
        )}
        {isDuo && (
          <Slider
            label="Unfold"
            value={s.fold}
            onChange={a.setFold}
            valueText={s.fold < 0.02 ? 'Closed' : s.fold > 0.98 ? 'Fully open' : `${Math.round(s.fold * 180)} degrees open`}
          />
        )}
      </div>

      <span className="cb-sep" aria-hidden="true" />

      <div className="cb-group cb-icons">
        <IconToggle label="Auto-rotate (R)" pressed={s.autoRotate} onClick={() => a.setAutoRotate(!s.autoRotate)}>
          <IconOrbit />
        </IconToggle>
        <IconToggle label={s.screenOn ? 'Screen off' : 'Screen on'} pressed={s.screenOn} onClick={() => a.setScreenOn(!s.screenOn)}>
          <IconScreen />
        </IconToggle>
        <IconToggle label={s.background === 'dark' ? 'Light backdrop' : 'Dark backdrop'} onClick={() => a.setBackground(s.background === 'dark' ? 'light' : 'dark')}>
          <IconContrast />
        </IconToggle>
        <IconToggle label="Save image" onClick={a.requestCapture}>
          <IconDownload />
        </IconToggle>
        <IconToggle label={fullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'} pressed={fullscreen} onClick={onToggleFullscreen}>
          {fullscreen ? <IconCollapse /> : <IconExpand />}
        </IconToggle>
        <button
          type="button"
          className="cb-icon cb-hide-touch"
          aria-expanded={s.shortcutsOpen}
          aria-controls="shortcuts-popover"
          aria-label="Keyboard shortcuts (?)"
          data-tip="Shortcuts (?)"
          onClick={() => a.setShortcutsOpen(!s.shortcutsOpen)}
        >
          <IconKeyboard />
        </button>
      </div>
    </div>
  );
}
