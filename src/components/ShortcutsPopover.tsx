import { useEffect, useRef } from 'react';
import { useStudio } from '../state/store';
import { SHORTCUTS } from './views';
import { IconX } from './Icons';

export function ShortcutsPopover() {
  const open = useStudio((s) => s.shortcutsOpen);
  const setOpen = useStudio((s) => s.setShortcutsOpen);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    ref.current?.focus();
    const onDown = (e: PointerEvent) => {
      const el = ref.current;
      const t = e.target as HTMLElement;
      if (el && !el.contains(t) && !t.closest('[aria-controls="shortcuts-popover"]')) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open, setOpen]);

  if (!open) return null;
  return (
    <div
      id="shortcuts-popover"
      ref={ref}
      className="shortcuts glass"
      role="dialog"
      aria-label="Keyboard shortcuts"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <div className="shortcuts-head">
        <p className="shortcuts-title">Keyboard shortcuts</p>
        <button type="button" className="icon-btn icon-btn-sm" aria-label="Close shortcuts" onClick={() => setOpen(false)}>
          <IconX size={14} />
        </button>
      </div>
      <ul>
        {SHORTCUTS.map((s) => (
          <li key={s.label}>
            <span className="keys">
              {s.keys.map((k, i) => (k === '–' ? <span key={i} className="keys-sep">–</span> : <kbd key={i}>{k}</kbd>))}
            </span>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
