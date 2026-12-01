import type { QueryClient } from "@tanstack/react-query";

// How long the data of a page the user left stays in memory (TanStack Query's
// gcTime), so the app holds little more than the page on screen.
// With the local library copy, lists come back from disk at no cost to the
// shared TIDAL request budget, so pages are let go after two minutes (enough
// for a quick back and forth). Without it, going back to a playlist or the
// liked songs means asking TIDAL again, so they are kept for 20 minutes.
export const PAGE_MEMORY_WITH_LIBRARY_COPY_MS = 2 * 60 * 1000;
export const PAGE_MEMORY_WITHOUT_LIBRARY_COPY_MS = 20 * 60 * 1000;

export function pageMemoryTime(isLibraryCopyOn: boolean): number {
  return isLibraryCopyOn ? PAGE_MEMORY_WITH_LIBRARY_COPY_MS : PAGE_MEMORY_WITHOUT_LIBRARY_COPY_MS;
}

// Page queries take no gcTime of their own; this default decides it. Data
// already cached keeps the time it was created with.
export function applyPageMemory(queryClient: QueryClient, isLibraryCopyOn: boolean): void {
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    ...defaults,
    queries: { ...defaults.queries, gcTime: pageMemoryTime(isLibraryCopyOn) },
  });
}
