import type { EnginePlaybackState } from "@/types/player";

// On Windows TIDAL's web player sometimes moves on to the queued track by itself
// and leaves it paused: no error, no freeze, and pressing play carries on.
// TIDAL's own app does the same, so it is the page's behaviour, not Waves'.
// Waves owns the queue and knows nobody asked for that pause, so it resumes the
// track. The guard only acts right after a change the engine made by itself,
// never after a pause the app asked for, and at most a couple of times per
// track, so a real problem still ends up paused.

// How soon after the engine moved on a pause counts as the page's own doing.
export const SELF_PAUSE_WINDOW_MS = 5000;
// A pause shorter than this is the page switching media elements, not a stop.
export const SELF_PAUSE_SETTLE_MS = 800;
export const MAX_RESUMES_PER_PLAYBACK = 2;

export interface GuardReading {
  playbackId: string | null;
  playbackState: EnginePlaybackState;
}

export class SelfPauseGuard {
  private playbackId: string | null = null;
  private startedAt = 0;
  private notPlayingSince: number | null = null;
  private resumes = 0;

  // The web player moved on to the queued track without being asked.
  trackStartedByEngine(playbackId: string | null, now: number): void {
    this.playbackId = playbackId;
    this.startedAt = now;
    this.notPlayingSince = null;
    this.resumes = 0;
  }

  // A track the app asked for: the engine's play command already makes sure it
  // starts, so the guard stays out of the way.
  trackStartedByApp(): void {
    this.playbackId = null;
    this.notPlayingSince = null;
  }

  // Whether the app should tell the web player to play again now.
  shouldResume(reading: GuardReading, pauseRequested: boolean, now: number): boolean {
    if (this.playbackId === null || reading.playbackId !== this.playbackId || pauseRequested) {
      this.notPlayingSince = null;
      return false;
    }
    // Only a plain pause: STALLED is buffering and IDLE means nothing is loaded.
    if (reading.playbackState !== "NOT_PLAYING") {
      this.notPlayingSince = null;
      return false;
    }
    this.notPlayingSince ??= now;
    if (this.notPlayingSince - this.startedAt > SELF_PAUSE_WINDOW_MS) return false;
    if (now - this.notPlayingSince < SELF_PAUSE_SETTLE_MS) return false;
    if (this.resumes >= MAX_RESUMES_PER_PLAYBACK) return false;
    this.resumes += 1;
    this.notPlayingSince = null;
    return true;
  }
}
