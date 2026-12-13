import type { ReleaseStatus } from '../shared/types';

export function StatusBadge({ status, compact = false }: { status: ReleaseStatus; compact?: boolean }) {
  const label = status === 'available' ? 'Available' : compact ? '2027' : 'Expected 2027';
  return (
    <span
      className={`badge badge-${status}`}
      title={status === 'available' ? 'Available now' : 'Expected 2027 — dimensions are estimates'}
      aria-label={status === 'available' ? 'Available now' : 'Expected 2027, dimensions are estimates'}
    >
      <span className="badge-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
