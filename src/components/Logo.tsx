import { useId } from 'react';

/** CaseView 3D mark: a phone inside a case shell, circled by an orbit (= rotate in 3D). */
export function LogoMark({ size = 30 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="logo-mark">
      <defs>
        <linearGradient id={`lg-${id}`} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8b8dff" />
          <stop offset="1" stopColor="#4338ca" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill={`url(#lg-${id})`} />
      <path d="M5.2 19.6c-1.3-2 2.4-5.2 8.6-7.3 6.2-2 11.6-2 12.9 0" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="10.4" y="6.2" width="11.2" height="19.6" rx="3.6" fill="#fff" fillOpacity=".16" stroke="#fff" strokeWidth="1.7" />
      <rect x="12.6" y="8.4" width="3.6" height="3.6" rx="1.2" fill="#fff" />
      <path d="M26.7 12.3c1.3 2-2.4 5.2-8.6 7.3-6.2 2-11.6 2-12.9 0" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <LogoMark />
      <span className="logo-word">
        CaseView<span className="logo-3d">3D</span>
      </span>
    </span>
  );
}
