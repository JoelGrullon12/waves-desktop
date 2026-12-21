import { describe, expect, it } from "vitest";
import { artworkUrl, largeArtworkUrl } from "@/lib/tidalImage";

const COVER = "https://resources.tidal.com/images/5f84028f/3fb2/4c83/b487/a2161aa64224/320x320.jpg";

describe("largeArtworkUrl", () => {
  it("asks TIDAL's CDN for the 1280 px file of a cover", () => {
    expect(largeArtworkUrl(COVER)).toBe(
      "https://resources.tidal.com/images/5f84028f/3fb2/4c83/b487/a2161aa64224/1280x1280.jpg",
    );
  });

  it("builds the 1280 px address from a bare artwork id", () => {
    expect(largeArtworkUrl("abc-123")).toBe("https://tidal.com/images/abc-123/1280x1280.jpg");
  });

  it("leaves other addresses alone", () => {
    const other = "https://example.com/cover.png";
    expect(largeArtworkUrl(other)).toBe(other);
  });

  it("returns nothing without a cover", () => {
    expect(largeArtworkUrl(null)).toBeUndefined();
    expect(artworkUrl(undefined)).toBeUndefined();
  });
});
