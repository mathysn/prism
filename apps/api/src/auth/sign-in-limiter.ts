export interface LimitDecision {
  allowed: boolean;
  /** Attempts left in the window after this one. */
  remaining: number;
  /** Seconds until the next attempt is allowed; 0 when allowed. */
  retryAfterS: number;
}

export interface SlidingWindowLimiterOptions {
  max: number;
  windowS: number;
  now?: () => number;
}

/**
 * In-memory sliding window: at most `max` hits per key over the last
 * `windowS` seconds. Enough for one API process; a Redis store would be
 * needed to share the count between several instances.
 */
export class SlidingWindowLimiter {
  readonly max: number;
  readonly windowMs: number;
  private readonly now: () => number;
  private readonly hits = new Map<string, number[]>();

  constructor({ max, windowS, now = Date.now }: SlidingWindowLimiterOptions) {
    this.max = max;
    this.windowMs = windowS * 1000;
    this.now = now;
  }

  /** Records an attempt for `key`, unless the limit is already reached. */
  hit(key: string): LimitDecision {
    const now = this.now();
    this.prune(now);
    const recent = this.hits.get(key) ?? [];
    if (recent.length >= this.max) {
      const oldest = recent[0] ?? now;
      return {
        allowed: false,
        remaining: 0,
        retryAfterS: Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000)),
      };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, remaining: this.max - recent.length, retryAfterS: 0 };
  }

  /** Drops hits older than the window, and keys left empty. */
  private prune(now: number): void {
    const since = now - this.windowMs;
    for (const [key, times] of this.hits) {
      const firstRecent = times.findIndex((time) => time > since);
      if (firstRecent === -1) this.hits.delete(key);
      else if (firstRecent > 0) times.splice(0, firstRecent);
    }
  }
}
