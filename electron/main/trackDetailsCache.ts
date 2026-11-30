import type { DatabaseSync } from "node:sqlite";
import type { Track } from "./tidalParsers";

// Tracks the app has already fetched by id, kept for a few days. Restoring the
// saved queue (up to 25 requests), opening Favorites (up to 3) and enriching the
// liked songs with their artwork (one request per 20 songs) used to ask TIDAL
// again at every start. Every copy of Waves shares one developer app, so these
// repeats came out of everyone's budget.
//
// Only reference data (titles, artists, album, artwork address), like the local
// library copy; never anything about streams. A few days keeps availability and
// artwork close enough to what TIDAL says.
export const TRACK_DETAILS_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export class TrackDetailsCache {
  constructor(
    private readonly databaseConnection: DatabaseSync,
    private readonly now: () => number = Date.now,
  ) {}

  // The stored tracks among `trackIds` that are still fresh.
  get(trackIds: string[]): Map<string, Track> {
    const found = new Map<string, Track>();
    if (trackIds.length === 0) return found;
    const oldestAccepted = new Date(this.now() - TRACK_DETAILS_MAX_AGE_MS).toISOString();
    const select = this.databaseConnection.prepare(
      "SELECT payload FROM cached_track_details WHERE track_id = ? AND stored_at > ?",
    );
    for (const trackId of new Set(trackIds)) {
      const row = select.get(trackId, oldestAccepted) as { payload: string } | undefined;
      if (!row) continue;
      try {
        found.set(trackId, JSON.parse(row.payload) as Track);
      } catch {
        // A damaged row is simply fetched again.
      }
    }
    return found;
  }

  store(tracks: Track[]): void {
    if (tracks.length === 0) return;
    const storedAt = new Date(this.now()).toISOString();
    const upsert = this.databaseConnection.prepare(
      `INSERT INTO cached_track_details (track_id, payload, stored_at) VALUES (?, ?, ?)
       ON CONFLICT(track_id) DO UPDATE SET payload = excluded.payload, stored_at = excluded.stored_at`,
    );
    this.databaseConnection.exec("BEGIN");
    try {
      for (const track of tracks) upsert.run(track.id, JSON.stringify(track), storedAt);
      this.databaseConnection.exec("COMMIT");
    } catch (error) {
      this.databaseConnection.exec("ROLLBACK");
      throw error;
    }
  }

  // Rows too old to be served are only taking space.
  prune(): void {
    const oldestAccepted = new Date(this.now() - TRACK_DETAILS_MAX_AGE_MS).toISOString();
    this.databaseConnection.prepare("DELETE FROM cached_track_details WHERE stored_at <= ?").run(oldestAccepted);
  }

  clear(): void {
    this.databaseConnection.exec("DELETE FROM cached_track_details");
  }
}
