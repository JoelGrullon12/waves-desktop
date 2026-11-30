import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isBotChallenge,
  RequestCounter,
  RequestRateLimiter,
  retryDelayMilliseconds,
  type RateLimiterOptions,
} from "./requestRateLimiter";

const OPTIONS: RateLimiterOptions = { capacity: 3, refillPerSecond: 2, backgroundReserve: 1 };

function track(limiter: RequestRateLimiter, priority: "interactive" | "background", log: string[], name: string) {
  void limiter.acquire(priority).then(() => log.push(name));
}

describe("RequestRateLimiter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-28T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lets a burst of `capacity` requests out at once, then paces the rest", async () => {
    const limiter = new RequestRateLimiter(OPTIONS);
    const log: string[] = [];
    for (let index = 0; index < 5; index++) track(limiter, "interactive", log, `r${index}`);
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual(["r0", "r1", "r2"]);
    await vi.advanceTimersByTimeAsync(500);
    expect(log).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(500);
    expect(log).toHaveLength(5);
  });

  it("serves interactive requests before background ones", async () => {
    const limiter = new RequestRateLimiter(OPTIONS);
    const log: string[] = [];
    // Drain the bucket first.
    for (let index = 0; index < 3; index++) track(limiter, "interactive", log, `first${index}`);
    await vi.advanceTimersByTimeAsync(0);
    track(limiter, "background", log, "background");
    track(limiter, "interactive", log, "click");
    await vi.advanceTimersByTimeAsync(500);
    expect(log.at(-1)).toBe("click");
    expect(log).not.toContain("background");
  });

  it("keeps a reserve: background work waits until more than one token is free", async () => {
    const limiter = new RequestRateLimiter(OPTIONS);
    const log: string[] = [];
    track(limiter, "background", log, "b0");
    track(limiter, "background", log, "b1");
    track(limiter, "background", log, "b2");
    await vi.advanceTimersByTimeAsync(0);
    // 3 tokens, reserve 1: two go out, the third waits for the bucket to refill.
    expect(log).toEqual(["b0", "b1"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(log).toEqual(["b0", "b1", "b2"]);
  });

  it("sends nothing during a pause and refills only after it", async () => {
    const limiter = new RequestRateLimiter(OPTIONS);
    const log: string[] = [];
    limiter.pauseFor(4000);
    track(limiter, "interactive", log, "a");
    track(limiter, "interactive", log, "b");
    // The bucket is empty when the pause ends: the first token comes 500 ms later.
    await vi.advanceTimersByTimeAsync(4499);
    expect(log).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(log).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(500);
    expect(log).toEqual(["a", "b"]);
  });
});

describe("retryDelayMilliseconds", () => {
  it("honours Retry-After, grows with the attempt and adds jitter", () => {
    expect(retryDelayMilliseconds("4", 0, () => 0)).toBe(4000);
    expect(retryDelayMilliseconds("4", 1, () => 0)).toBe(8000);
    expect(retryDelayMilliseconds("4", 0, () => 0.5)).toBe(4500);
  });

  it("falls back to a short wait without a usable header", () => {
    expect(retryDelayMilliseconds(undefined, 0, () => 0)).toBe(1000);
    expect(retryDelayMilliseconds("soon", 0, () => 0)).toBe(1000);
    expect(retryDelayMilliseconds("0", 0, () => 0)).toBe(1000);
  });
});

describe("isBotChallenge", () => {
  it("recognises the captcha answer only on a 403", () => {
    expect(isBotChallenge(403, { url: "https://geo.captcha-delivery.com/captcha/?x=1" })).toBe(true);
    expect(isBotChallenge(403, "<html>DataDome</html>")).toBe(true);
    expect(isBotChallenge(403, { errors: [{ detail: "Access tier is insufficient" }] })).toBe(false);
    expect(isBotChallenge(429, "captcha-delivery")).toBe(false);
  });
});

describe("RequestCounter", () => {
  it("summarises and resets, and stays quiet when nothing happened", () => {
    const counter = new RequestCounter();
    expect(counter.takeSummary("app")).toBeNull();
    counter.countRequest();
    counter.countRequest();
    counter.countRateLimited();
    expect(counter.takeSummary("app")).toMatch(/^api: 2 app request\(s\) in the last \d+ min, 1 rate-limited/);
    expect(counter.takeSummary("app")).toBeNull();
  });
});
