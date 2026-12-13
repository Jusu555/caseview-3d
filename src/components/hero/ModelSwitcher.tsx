import type { CSSProperties } from 'react';
import { PHONES, PHONE_ORDER } from '../../data/phones';
import type { PhoneModelId } from '../../shared/types';
import { useStudio } from '../../state/store';

export const SHORT_NAMES: Record<PhoneModelId, string> = {
  'iphone-18-pro': '18 Pro',
  'iphone-18-pro-max': 'Pro Max',
  'iphone-duo': 'Duo',
  'iphone-18': '18',
  'iphone-18e': '18e',
  'iphone-air-2': 'Air 2',
};

export function ModelSwitcher() {
  const phoneId = useStudio((s) => s.phoneId);
  const colorId = useStudio((s) => s.colorId);
  const setPhone = useStudio((s) => s.setPhone);
  const setColor = useStudio((s) => s.setColor);
  const spec = PHONES[phoneId];
  const color = spec.colors.find((c) => c.id === colorId) ?? spec.colors[0];

  return (
    <div className="switcher">
      <div className="switcher-models" role="group" aria-label="iPhone model">
        <span className="switcher-prefix" aria-hidden="true">
          iPhone
        </span>
        {PHONE_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            className="switcher-model"
            aria-pressed={id === phoneId}
            aria-label={PHONES[id].name + (PHONES[id].status === 'expected' ? ' (expected 2027)' : '')}
            onClick={() => setPhone(id)}
          >
            {SHORT_NAMES[id]}
          </button>
        ))}
      </div>
      <div className="switcher-colors">
        <div className="switcher-dots" role="group" aria-label={`${spec.name} colour`}>
          {spec.colors.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === color.id}
              aria-label={c.name}
              title={c.name}
              className="dot"
              style={{ '--dot': c.hex } as CSSProperties}
              onClick={() => setColor(c.id)}
            />
          ))}
        </div>
        <p className="switcher-meta">
          <span className="switcher-color">{color.name}</span>
          {spec.status === 'expected' && <span className="switcher-note">Expected 2027 · estimated dimensions</span>}
        </p>
      </div>
    </div>
  );
}
