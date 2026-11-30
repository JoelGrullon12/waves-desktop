import { describe, expect, it } from "vitest";
import {
  chooseCacheRefreshMode,
  FULL_REFRESH_MAX_AGE_MS,
  mergeLikedHead,
  playlistsNeedingWalk,
  STARTUP_REFRESH_MIN_AGE_MS,
  type CacheRefreshState,
} from "./cacheRefreshPlan";

const NOW = Date.parse("2026-11-28T12:00:00Z");
const ago = (milliseconds: number) => new Date(NOW - milliseconds).toISOString();

function state(overrides: Partial<CacheRefreshState>): CacheRefreshState {
  return {
    trigger: "startup",
    now: NOW,
    lastRefreshAt: ago(STARTUP_REFRESH_MIN_AGE_MS + 1),
    lastFullRefreshAt: ago(60_000),
    hasLikedCopy: true,
    ...overrides,
  };
}

describe("chooseCacheRefreshMode", () => {
  it("walks everything when asked, when nothing is copied and once a week", () => {
    expect(chooseCacheRefreshMode(state({ trigger: "manual" }))).toBe("full");
    expect(chooseCacheRefreshMode(state({ hasLikedCopy: false }))).toBe("full");
    expect(chooseCacheRefreshMode(state({ lastFullRefreshAt: ago(FULL_REFRESH_MAX_AGE_MS) }))).toBe("full");
    expect(chooseCacheRefreshMode(state({ lastFullRefreshAt: null }))).toBe("full");
  });

  it("skips a start soon after the last refresh and refreshes what changed otherwise", () => {
    expect(chooseCacheRefreshMode(state({ lastRefreshAt: ago(60_000) }))).toBe("skip");
    expect(chooseCacheRefreshMode(state({}))).toBe("incremental");
    expect(chooseCacheRefreshMode(state({ lastRefreshAt: null }))).toBe("incremental");
  });
});

describe("playlistsNeedingWalk", () => {
  it("walks new, modified and undated playlists only", () => {
    const stored = new Map<string, string | null>([
      ["same", "2026-11-01"],
      ["changed", "2026-11-01"],
      ["undated", null],
    ]);
    expect(
      playlistsNeedingWalk(
        [
          { id: "same", lastModifiedAt: "2026-11-01" },
          { id: "changed", lastModifiedAt: "2026-11-20" },
          { id: "undated", lastModifiedAt: "2026-11-01" },
          { id: "new", lastModifiedAt: "2026-11-02" },
          { id: "no-date", lastModifiedAt: null },
        ],
        new Map([...stored, ["no-date", "2026-11-01"]]),
      ),
    ).toEqual(["changed", "undated", "new", "no-date"]);
  });
});

describe("mergeLikedHead", () => {
  const stored = ["a", "b", "c", "d", "e", "f", "g"];

  it("puts new likes in front of the unchanged stored list", () => {
    expect(mergeLikedHead(["x", "y", "a", "b", "c"], stored, 3)).toEqual(["x", "y", ...stored]);
  });

  it("asks for more while the head has not reached the stored list", () => {
    expect(mergeLikedHead(["x", "y", "a"], stored, 3)).toBeNull();
  });

  it("drops a song removed near the top", () => {
    expect(mergeLikedHead(["a", "c", "d", "e"], stored, 3)).toEqual(["a", "c", "d", "e", "f", "g"]);
  });

  it("moves a song liked again to the top without duplicating it", () => {
    expect(mergeLikedHead(["f", "a", "b", "c"], stored, 3)).toEqual(["f", "a", "b", "c", "d", "e", "g"]);
  });

  it("does not trust a single matching id", () => {
    expect(mergeLikedHead(["x", "c", "y", "z"], stored, 3)).toBeNull();
  });
});
