import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DATABASE_SCHEMA } from "./databaseSchema";
import { ResponseCache } from "./responseCache";

const HOUR = 60 * 60 * 1000;
let now = 0;
let cache: ResponseCache;

beforeEach(() => {
  const databaseConnection = new DatabaseSync(":memory:");
  databaseConnection.exec(DATABASE_SCHEMA);
  now = Date.parse("2026-11-28T12:00:00Z");
  cache = new ResponseCache(databaseConnection, () => now);
});

describe("ResponseCache", () => {
  it("serves the stored answer while it is fresh and asks again once it is old", async () => {
    const produce = vi.fn().mockResolvedValueOnce(["first"]).mockResolvedValueOnce(["second"]);
    expect(await cache.remember("albums", HOUR, produce)).toEqual(["first"]);
    now += HOUR - 1;
    expect(await cache.remember("albums", HOUR, produce)).toEqual(["first"]);
    now += 2;
    expect(await cache.remember("albums", HOUR, produce)).toEqual(["second"]);
    expect(produce).toHaveBeenCalledTimes(2);
  });

  it("asks again when forced", async () => {
    const produce = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    await cache.remember("feed", HOUR, produce);
    expect(await cache.remember("feed", HOUR, produce, { force: true })).toBe(2);
  });

  it("falls back to an old answer when the refresh fails, and fails without one", async () => {
    await cache.remember("mixes", HOUR, () => Promise.resolve(["old"]));
    now += 2 * HOUR;
    expect(await cache.remember("mixes", HOUR, () => Promise.reject(new Error("HTTP 429")))).toEqual(["old"]);
    await expect(cache.remember("other", HOUR, () => Promise.reject(new Error("HTTP 429")))).rejects.toThrow(
      "HTTP 429",
    );
  });

  it("shares one fetch between simultaneous callers", async () => {
    let resolve: (value: string) => void = () => {};
    const produce = vi.fn(() => new Promise<string>((done) => (resolve = done)));
    const first = cache.remember("row", HOUR, produce);
    const second = cache.remember("row", HOUR, produce);
    resolve("value");
    expect(await Promise.all([first, second])).toEqual(["value", "value"]);
    expect(produce).toHaveBeenCalledTimes(1);
  });

  it("forgets everything on clear", async () => {
    await cache.remember("row", HOUR, () => Promise.resolve("a"));
    cache.clear();
    expect(await cache.remember("row", HOUR, () => Promise.resolve("b"))).toBe("b");
  });
});
