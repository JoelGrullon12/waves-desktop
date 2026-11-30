import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { DATABASE_SCHEMA } from "./databaseSchema";
import type { Track } from "./tidalParsers";
import { TRACK_DETAILS_MAX_AGE_MS, TrackDetailsCache } from "./trackDetailsCache";

function track(id: string): Track {
  return { id, title: `Title ${id}`, duration: 100, artists: [], album: null, isPlayable: true } as unknown as Track;
}

let now = 0;
let cache: TrackDetailsCache;

beforeEach(() => {
  const databaseConnection = new DatabaseSync(":memory:");
  databaseConnection.exec(DATABASE_SCHEMA);
  now = Date.parse("2026-11-28T12:00:00Z");
  cache = new TrackDetailsCache(databaseConnection, () => now);
});

describe("TrackDetailsCache", () => {
  it("returns only the stored tracks among those asked", () => {
    cache.store([track("a"), track("b")]);
    const found = cache.get(["a", "c", "a"]);
    expect([...found.keys()]).toEqual(["a"]);
    expect(found.get("a")?.title).toBe("Title a");
  });

  it("stops serving a track once it is too old, and prune removes it", () => {
    cache.store([track("a")]);
    now += TRACK_DETAILS_MAX_AGE_MS - 1;
    expect(cache.get(["a"]).size).toBe(1);
    now += 1;
    expect(cache.get(["a"]).size).toBe(0);
    cache.prune();
    now -= TRACK_DETAILS_MAX_AGE_MS;
    expect(cache.get(["a"]).size).toBe(0);
  });

  it("refreshes the date when a track is stored again, and forgets everything on clear", () => {
    cache.store([track("a")]);
    now += TRACK_DETAILS_MAX_AGE_MS - 10;
    cache.store([track("a")]);
    now += 20;
    expect(cache.get(["a"]).size).toBe(1);
    cache.clear();
    expect(cache.get(["a"]).size).toBe(0);
  });
});
