import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { applyPageMemory, pageMemoryTime } from "@/lib/pageMemory";

describe("page memory", () => {
  it("lets pages go sooner when the library copy can bring them back", () => {
    expect(pageMemoryTime(true)).toBe(2 * 60 * 1000);
    expect(pageMemoryTime(false)).toBe(20 * 60 * 1000);
  });

  it("sets the default gcTime and keeps the other defaults", () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });
    applyPageMemory(queryClient, true);
    expect(queryClient.getDefaultOptions().queries).toEqual({
      refetchOnWindowFocus: false,
      gcTime: 2 * 60 * 1000,
    });
  });
});
