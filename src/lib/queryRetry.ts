// Whether a failed query is worth one more try.
//
// The main process already retries a TIDAL request that was rate limited (429)
// up to four times, and TIDAL's answer to a bad request will not change, so a
// failure that reaches the renderer with an HTTP status in it is final.
// Retrying it here used to multiply one failing query into up to 20 requests
// against a limit that all copies of Waves may share. Only failures without a
// status (a dropped connection, a timeout) get a single second chance.
export const MAX_QUERY_RETRIES = 1;

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_QUERY_RETRIES) return false;
  const message = error instanceof Error ? error.message : String(error);
  return !/HTTP \d{3}/.test(message);
}
