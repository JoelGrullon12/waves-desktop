import { describe, expect, it } from "vitest";
import { CLOSED_PANELS, withNowPlaying, withQueue } from "@/lib/panelState";

describe("panel state", () => {
  it("opens the queue with Now playing and closes both together", () => {
    const opened = withNowPlaying(CLOSED_PANELS, true);
    expect(opened).toEqual({ isNowPlayingOpen: true, isQueueOpen: true, queueOpenedWithNowPlaying: true });
    expect(withNowPlaying(opened, false)).toEqual(CLOSED_PANELS);
  });

  it("keeps a queue that was already open when Now playing closes", () => {
    const queueOpen = withQueue(CLOSED_PANELS, true);
    const opened = withNowPlaying(queueOpen, true);
    expect(opened.queueOpenedWithNowPlaying).toBe(false);
    const closed = withNowPlaying(opened, false);
    expect(closed.isQueueOpen).toBe(true);
    expect(closed.isNowPlayingOpen).toBe(false);
  });

  it("leaves the queue alone once the user toggled it while Now playing was open", () => {
    const opened = withNowPlaying(CLOSED_PANELS, true);
    const reopened = withQueue(withQueue(opened, false), true);
    expect(withNowPlaying(reopened, false).isQueueOpen).toBe(true);
  });

  it("ignores opening or closing Now playing twice", () => {
    const opened = withNowPlaying(CLOSED_PANELS, true);
    expect(withNowPlaying(opened, true)).toBe(opened);
    expect(withNowPlaying(CLOSED_PANELS, false)).toBe(CLOSED_PANELS);
  });
});
