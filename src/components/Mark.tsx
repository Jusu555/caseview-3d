/** CaseView mark: a phone outline with a solid camera block, drawn on a 24-unit grid. */
export function Mark({ size = 24, title }: { size?: number; title?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className="mark"
    >
      <rect x="5.25" y="1.75" width="13.5" height="20.5" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="8" y="4.5" width="5.5" height="5.5" rx="1.6" fill="var(--accent)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <Mark size={26} />
      <span className="wordmark-text">
        CaseView<span className="wordmark-3d">3D</span>
      </span>
    </span>
  );
}
