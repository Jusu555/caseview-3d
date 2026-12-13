/** Tiny in-memory LRU with TTL, plus a fixed-window rate limiter. */

export class LruCache<V> {
  private map = new Map<string, { value: V; expires: number; size: number }>();
  private totalSize = 0;

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number,
    private readonly maxTotalSize = Infinity,
  ) {}

  get(key: string): V | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) {
      this.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }

  set(key: string, value: V, size = 1): void {
    if (size > this.maxTotalSize) return;
    this.delete(key);
    this.map.set(key, { value, expires: Date.now() + this.ttlMs, size });
    this.totalSize += size;
    while (this.map.size > this.maxEntries || this.totalSize > this.maxTotalSize) {
      const oldest = this.map.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.delete(oldest);
    }
  }

  delete(key: string): void {
    const hit = this.map.get(key);
    if (hit) {
      this.totalSize -= hit.size;
      this.map.delete(key);
    }
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
    this.totalSize = 0;
  }
}

export class RateLimiter {
  private hits = new Map<string, { count: number; reset: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Returns seconds until retry if limited, else 0. */
  check(key: string): number {
    const now = Date.now();
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k);
    }
    const h = this.hits.get(key);
    if (!h || h.reset < now) {
      this.hits.set(key, { count: 1, reset: now + this.windowMs });
      return 0;
    }
    h.count++;
    if (h.count > this.limit) return Math.ceil((h.reset - now) / 1000);
    return 0;
  }
}
