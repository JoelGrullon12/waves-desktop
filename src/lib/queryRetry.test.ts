import { describe, expect, it } from "vitest";
import { shouldRetryQuery } from "./queryRetry";

describe("shouldRetryQuery", () => {
  it("gives a network failure one more try and no more", () => {
    const networkError = new Error("TIDAL API GET request failed: timeout of 15000ms exceeded");
    expect(shouldRetryQuery(0, networkError)).toBe(true);
    expect(shouldRetryQuery(1, networkError)).toBe(false);
  });

  it("never retries an answer from TIDAL, rate limits included", () => {
    expect(shouldRetryQuery(0, new Error("TIDAL API GET /searchResults failed with HTTP 429"))).toBe(false);
    expect(shouldRetryQuery(0, "Error invoking remote method: TIDAL API GET /albums/1 failed with HTTP 404")).toBe(
      false,
    );
  });
});
