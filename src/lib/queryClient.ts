import { QueryClient } from "@tanstack/react-query";
import { shouldRetryQuery } from "./queryRetry";

// Shared instance so logout can drop the previous account's cached catalog data.
//
// Every copy of Waves signs in through one shared TIDAL developer app, so the
// defaults are chosen to spend as few requests as possible: no refetch when the
// window comes back into focus or the network returns (restoring the window
// used to reload Home and the liked songs), and almost no retries (see
// queryRetry.ts). Views refresh by their own staleTime or by a button.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});
