import { describe, expect, it } from "vitest";
import {
  mergeLegacyCount,
  newEventId,
  trackTotal,
  validLegacyCount,
  validPlayEvent,
  type LegacyCount,
} from "./playSync";

function legacy(deviceId: string, playCount: number, shared: boolean, lastPlayedAt: string | null = null): LegacyCount {
  return { deviceId, trackId: "t", playCount, lastPlayedAt, shared };
}

describe("trackTotal", () => {
  it("adds events to the legacy counts of devices that never synced", () => {
    expect(trackTotal(3, "2026-11-20", [legacy("a", 5, false), legacy("b", 2, false)])).toEqual({
      playCount: 10,
      lastPlayedAt: "2026-11-20",
    });
  });

  it("counts the devices that shared one total through Turso once, by their highest count", () => {
    const total = trackTotal(1, null, [legacy("a", 40, true), legacy("b", 38, true), legacy("old", 39, true)]);
    expect(total.playCount).toBe(41);
  });

  it("mixes both kinds and keeps the latest date", () => {
    const total = trackTotal(
      0,
      null,
      [legacy("a", 10, true, "2026-10-01"), legacy("b", 8, true, "2026-11-01"), legacy("c", 4, false, "2026-09-01")],
    );
    expect(total).toEqual({ playCount: 14, lastPlayedAt: "2026-11-01" });
  });

  it("is zero for a track nobody played", () => {
    expect(trackTotal(0, null, [])).toEqual({ playCount: 0, lastPlayedAt: null });
  });
});

describe("mergeLegacyCount", () => {
  it("keeps the higher count and the later date of two copies", () => {
    expect(mergeLegacyCount(legacy("a", 3, false, "2026-11-01"), legacy("a", 5, false, "2026-10-01"))).toEqual(
      legacy("a", 5, false, "2026-11-01"),
    );
    expect(mergeLegacyCount(undefined, legacy("a", 2, true))).toEqual(legacy("a", 2, true));
  });
});

describe("newEventId", () => {
  it("is a short url-safe id that differs every time", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newEventId()));
    expect(ids.size).toBe(1000);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });
});

describe("validation of synced rows", () => {
  it("accepts a well-formed event and drops a damaged one", () => {
    const event = { eventId: "abc", trackId: "123", deviceId: "dev", playedAt: "2026-11-28T10:00:00.000Z" };
    expect(validPlayEvent(event)).toEqual(event);
    expect(validPlayEvent({ ...event, playedAt: "yesterday" })).toBeNull();
    expect(validPlayEvent({ ...event, trackId: "../x" })).toBeNull();
  });

  it("accepts a legacy row and drops a negative or fractional count", () => {
    expect(validLegacyCount({ deviceId: "d", trackId: "1", playCount: 4, lastPlayedAt: null, shared: true })).toEqual({
      deviceId: "d",
      trackId: "1",
      playCount: 4,
      lastPlayedAt: null,
      shared: true,
    });
    expect(validLegacyCount({ deviceId: "d", trackId: "1", playCount: -1 })).toBeNull();
    expect(validLegacyCount({ deviceId: "d", trackId: "1", playCount: 1.5 })).toBeNull();
  });
});
