// Client-side pacing of the TIDAL API requests.
//
// TIDAL publishes no numbers for its rate limit. What has been measured (2026)
// is a burst of about 8 requests and then roughly 1-3 requests per second, with
// every 429 carrying the same `Retry-After: 4`. Every copy of Waves signs in
// through one shared developer app, so a copy that bursts at 12-20 requests per
// second (what a start used to do) eats a budget its other users may share.
// The bucket below keeps one user under that rate and lets interactive
// requests (what the user is looking at) go before background work (the local
// library copy).

export type RequestPriority = "interactive" | "background";

export interface RateLimiterOptions {
  // Requests that may go out back to back after a quiet period.
  capacity: number;
  refillPerSecond: number;
  // Background work only takes a token when at least this many are left, so a
  // click never waits behind a library refresh.
  backgroundReserve: number;
}

export const TIDAL_RATE_LIMIT: RateLimiterOptions = {
  capacity: 6,
  refillPerSecond: 2,
  backgroundReserve: 2,
};

export class RequestRateLimiter {
  private tokens: number;
  private updatedAt: number;
  private pausedUntil = 0;
  private readonly waiting: Record<RequestPriority, Array<() => void>> = {
    interactive: [],
    background: [],
  };
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: RateLimiterOptions) {
    this.tokens = options.capacity;
    this.updatedAt = Date.now();
  }

  acquire(priority: RequestPriority): Promise<void> {
    return new Promise((resolve) => {
      this.waiting[priority].push(resolve);
      this.grant();
    });
  }

  // TIDAL answered 429 (or blocked the request): nothing of this session goes
  // out until the pause is over, instead of every queued request hitting the
  // same wall.
  pauseFor(milliseconds: number): void {
    this.pausedUntil = Math.max(this.pausedUntil, Date.now() + milliseconds);
    this.tokens = 0;
    // The bucket starts filling again when the pause ends, not during it, so
    // the first requests after a 429 trickle out instead of bursting.
    this.updatedAt = this.pausedUntil;
    this.schedule();
  }

  pendingCount(): number {
    return this.waiting.interactive.length + this.waiting.background.length;
  }

  private refill(now: number): void {
    const elapsedSeconds = Math.max(0, now - this.updatedAt) / 1000;
    this.tokens = Math.min(this.options.capacity, this.tokens + elapsedSeconds * this.options.refillPerSecond);
    this.updatedAt = now;
  }

  private grant(): void {
    const now = Date.now();
    if (now < this.pausedUntil) {
      this.schedule();
      return;
    }
    this.refill(now);
    while (this.tokens >= 1) {
      const next = this.waiting.interactive.shift() ?? this.nextBackground();
      if (!next) break;
      this.tokens -= 1;
      next();
    }
    this.schedule();
  }

  private nextBackground(): (() => void) | undefined {
    if (this.waiting.background.length === 0) return undefined;
    if (this.tokens < 1 + this.options.backgroundReserve) return undefined;
    return this.waiting.background.shift();
  }

  // Recomputed on every change: a click queued behind background work needs a
  // token sooner than the background work did.
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.pendingCount() === 0) return;
    const now = Date.now();
    const untilUnpaused = Math.max(0, this.pausedUntil - now);
    const tokensNeeded =
      this.waiting.interactive.length > 0 ? 1 : 1 + this.options.backgroundReserve;
    const untilToken = Math.max(0, ((tokensNeeded - this.tokens) / this.options.refillPerSecond) * 1000);
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.grant();
      },
      Math.max(untilUnpaused, Math.ceil(untilToken), 1),
    );
  }
}

const MINIMUM_RETRY_DELAY_MS = 500;
const RETRY_JITTER_MS = 1000;

// TIDAL sends the same Retry-After to everyone; waiting exactly that long would
// make every throttled client come back at the same moment. A random extra
// spreads them out. The wait grows with each attempt.
export function retryDelayMilliseconds(
  retryAfterHeader: string | undefined,
  attempt: number,
  random: () => number = Math.random,
): number {
  const parsed = Number.parseInt(retryAfterHeader ?? "", 10);
  const retryAfterSeconds = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  const base = Math.max(MINIMUM_RETRY_DELAY_MS, retryAfterSeconds * 1000) * (attempt + 1);
  return base + Math.floor(random() * RETRY_JITTER_MS);
}

// TIDAL's bot protection answers 403 with a captcha page instead of the API's
// JSON error. A request can not solve it, so it is not retried; the session
// just stops sending for a while.
export function isBotChallenge(status: number | null, responseBody: unknown): boolean {
  if (status !== 403) return false;
  const text = typeof responseBody === "string" ? responseBody : JSON.stringify(responseBody ?? "");
  return /captcha-delivery|datadome/i.test(text);
}

// How many requests went out, for the log: the shared developer app has no
// published quota, so this is how the real cost of a copy is known.
export class RequestCounter {
  private requests = 0;
  private rateLimited = 0;
  private since = Date.now();

  countRequest(): void {
    this.requests += 1;
  }

  countRateLimited(): void {
    this.rateLimited += 1;
  }

  // Null when nothing happened since the last summary.
  takeSummary(label: string): string | null {
    if (this.requests === 0 && this.rateLimited === 0) return null;
    const minutes = Math.max(1, Math.round((Date.now() - this.since) / 60_000));
    const summary =
      `api: ${this.requests} ${label} request(s) in the last ${minutes} min` +
      (this.rateLimited > 0 ? `, ${this.rateLimited} rate-limited (429)` : "");
    this.requests = 0;
    this.rateLimited = 0;
    this.since = Date.now();
    return summary;
  }
}
