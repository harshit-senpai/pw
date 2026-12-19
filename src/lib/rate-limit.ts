/**
 * Fixed-window rate limiter held in memory. Each server instance keeps its own
 * counts, so on a multi-instance host this is a per-instance cap; a shared store
 * (or the platform firewall) would be needed for a global one.
 *
 * Every window has the same length and a key is re-inserted when its window
 * restarts, so the Map stays ordered by expiry: expired keys are always at the
 * front, and pruning stops at the first live one. Each hit is O(1) amortised,
 * and `maxKeys` bounds memory even under a flood of distinct keys.
 */
export class FixedWindowLimiter {
  private readonly buckets = new Map<string, { count: number; reset: number }>();

  constructor(
    private readonly windowMs = 60_000,
    private readonly maxKeys = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records a hit for `key`; returns false once the key is over `limit` in the current window. */
  hit(key: string, limit: number): boolean {
    const now = this.now();
    this.prune(now);

    const bucket = this.buckets.get(key);
    if (bucket) {
      bucket.count++;
      return bucket.count <= limit;
    }
    this.buckets.set(key, { count: 1, reset: now + this.windowMs });
    if (this.buckets.size > this.maxKeys) {
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
    return 1 <= limit;
  }

  get size(): number {
    return this.buckets.size;
  }

  private prune(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.reset > now) break;
      this.buckets.delete(key);
    }
  }
}
