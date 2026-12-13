import type { Marketplace } from '../shared/types';
import { marketplaceMeta } from './marketplaces';

/** Text monogram tile for a store (intentionally not a reproduction of any logo). */
export function StoreMark({ id, size = 'md' }: { id: Marketplace | null | undefined; size?: 'sm' | 'md' | 'lg' }) {
  const m = marketplaceMeta(id);
  return (
    <span className={`store-mark store-mark-${size}`} style={{ '--tint': m.tint } as React.CSSProperties} aria-hidden="true">
      {m.mono}
    </span>
  );
}
