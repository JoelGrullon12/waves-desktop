import { describe, expect, it } from "vitest";
import { canGoBack, canGoForward, nextHistoryBounds } from "@/lib/historyBounds";

describe("history bounds", () => {
  it("follows pages opened one after another", () => {
    let bounds = { index: 0, furthestIndex: 0 };
    expect(canGoBack(bounds)).toBe(false);
    bounds = nextHistoryBounds(bounds, 1, "PUSH");
    bounds = nextHistoryBounds(bounds, 2, "PUSH");
    expect(canGoBack(bounds)).toBe(true);
    expect(canGoForward(bounds)).toBe(false);
  });

  it("can go forward again after going back", () => {
    let bounds = { index: 2, furthestIndex: 2 };
    bounds = nextHistoryBounds(bounds, 1, "POP");
    expect(canGoForward(bounds)).toBe(true);
    bounds = nextHistoryBounds(bounds, 2, "POP");
    expect(canGoForward(bounds)).toBe(false);
  });

  it("drops the forward entries when a new page is opened after going back", () => {
    let bounds = { index: 3, furthestIndex: 3 };
    bounds = nextHistoryBounds(bounds, 1, "POP");
    bounds = nextHistoryBounds(bounds, 2, "PUSH");
    expect(canGoForward(bounds)).toBe(false);
  });

  it("keeps the bounds when a page replaces itself (typing a search)", () => {
    const bounds = nextHistoryBounds({ index: 1, furthestIndex: 3 }, 1, "REPLACE");
    expect(bounds).toEqual({ index: 1, furthestIndex: 3 });
  });
});
