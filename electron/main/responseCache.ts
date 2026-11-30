import type { DatabaseSync } from "node:sqlite";

// Keeps answers that change slowly (the Home rows, the releases feed) on disk
// for a while. Recent albums alone cost about 27 requests, and they used to be
// asked again at every start. Every copy of Waves shares one TIDAL developer
// app, so what one copy does not ask again is budget left for everyone.

interface CachedResponseRow {
  payload: string;
  stored_at: string;
}

export interface RememberOptions {
  // The user asked for fresh data (a refresh button).
  force?: boolean;
}

export class ResponseCache {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly databaseConnection: DatabaseSync,
    private readonly now: () => number = Date.now,
  ) {}

  // The stored answer while it is younger than `maxAgeMilliseconds`, otherwise
  // a new one from `produce`. If producing fails, an older answer is better
  // than an empty Home row, so it is served instead of the error.
  async remember<T>(
    key: string,
    maxAgeMilliseconds: number,
    produce: () => Promise<T>,
    options: RememberOptions = {},
  ): Promise<T> {
    const stored = this.read<T>(key);
    if (stored && !options.force && this.now() - stored.storedAt < maxAgeMilliseconds) {
      return stored.value;
    }
    // Two views asking for the same row at once share one fetch.
    const pending = this.inFlight.get(key) as Promise<T> | undefined;
    if (pending) return pending;
    const fetching = produce()
      .then((value) => {
        this.write(key, value);
        return value;
      })
      .catch((error: unknown) => {
        if (stored) {
          console.warn(
            `response-cache: serving the stored "${key}" after a failed refresh: ` +
              (error instanceof Error ? error.message : String(error)),
          );
          return stored.value;
        }
        throw error;
      })
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, fetching);
    return fetching;
  }

  // Another account signs in: nothing of the previous one may show.
  clear(): void {
    this.databaseConnection.exec("DELETE FROM cached_responses");
  }

  private read<T>(key: string): { value: T; storedAt: number } | null {
    const row = this.databaseConnection
      .prepare("SELECT payload, stored_at FROM cached_responses WHERE cache_key = ?")
      .get(key) as CachedResponseRow | undefined;
    if (!row) return null;
    const storedAt = Date.parse(row.stored_at);
    if (!Number.isFinite(storedAt)) return null;
    try {
      return { value: JSON.parse(row.payload) as T, storedAt };
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    this.databaseConnection
      .prepare(
        `INSERT INTO cached_responses (cache_key, payload, stored_at) VALUES (?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, stored_at = excluded.stored_at`,
      )
      .run(key, JSON.stringify(value), new Date(this.now()).toISOString());
  }
}
