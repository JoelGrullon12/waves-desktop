import { describe, expect, it } from "vitest";
import {
  MAX_RESUMES_PER_PLAYBACK,
  SELF_PAUSE_SETTLE_MS,
  SELF_PAUSE_WINDOW_MS,
  SelfPauseGuard,
} from "@/lib/selfPauseGuard";

const PAUSED = { playbackId: "p2", playbackState: "NOT_PLAYING" as const };
const PLAYING = { playbackId: "p2", playbackState: "PLAYING" as const };

function guardStartedAt(now: number): SelfPauseGuard {
  const guard = new SelfPauseGuard();
  guard.trackStartedByEngine("p2", now);
  return guard;
}

describe("SelfPauseGuard", () => {
  it("resumes a track the engine moved on to and then left paused", () => {
    const guard = guardStartedAt(0);
    expect(guard.shouldResume(PAUSED, false, 100)).toBe(false);
    expect(guard.shouldResume(PAUSED, false, 100 + SELF_PAUSE_SETTLE_MS)).toBe(true);
  });

  it("ignores the short pause of the page switching media elements", () => {
    const guard = guardStartedAt(0);
    expect(guard.shouldResume(PAUSED, false, 100)).toBe(false);
    expect(guard.shouldResume(PLAYING, false, 500)).toBe(false);
    expect(guard.shouldResume(PAUSED, false, 600)).toBe(false);
    expect(guard.shouldResume(PAUSED, false, 600 + SELF_PAUSE_SETTLE_MS - 1)).toBe(false);
  });

  it("leaves a pause the app asked for alone", () => {
    const guard = guardStartedAt(0);
    expect(guard.shouldResume(PAUSED, true, 100)).toBe(false);
    expect(guard.shouldResume(PAUSED, true, 100 + SELF_PAUSE_SETTLE_MS)).toBe(false);
  });

  it("leaves a pause that starts well into the track alone", () => {
    const guard = guardStartedAt(0);
    const late = SELF_PAUSE_WINDOW_MS + 1;
    expect(guard.shouldResume(PAUSED, false, late)).toBe(false);
    expect(guard.shouldResume(PAUSED, false, late + SELF_PAUSE_SETTLE_MS)).toBe(false);
  });

  it("does not act on tracks the app started, buffering or another playback", () => {
    const guard = guardStartedAt(0);
    expect(guard.shouldResume({ playbackId: "p2", playbackState: "STALLED" }, false, 5000)).toBe(false);
    expect(guard.shouldResume({ playbackId: "p3", playbackState: "NOT_PLAYING" }, false, 2000)).toBe(false);
    guard.trackStartedByApp();
    expect(guard.shouldResume(PAUSED, false, 100)).toBe(false);
    expect(guard.shouldResume(PAUSED, false, 100 + SELF_PAUSE_SETTLE_MS)).toBe(false);
  });

  it("gives up after a few attempts so a real problem stays paused", () => {
    const guard = guardStartedAt(0);
    let now = 0;
    let resumes = 0;
    for (let attempt = 0; attempt < MAX_RESUMES_PER_PLAYBACK + 2; attempt += 1) {
      guard.shouldResume(PAUSED, false, now);
      now += SELF_PAUSE_SETTLE_MS;
      if (guard.shouldResume(PAUSED, false, now)) resumes += 1;
      now += 10;
    }
    expect(resumes).toBe(MAX_RESUMES_PER_PLAYBACK);
  });
});
