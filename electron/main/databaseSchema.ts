// Kept apart from database.ts (which needs Electron's `app`) so repositories
// can be unit-tested against an in-memory database with the real schema.
export const DATABASE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS track_plays (
    track_id        TEXT PRIMARY KEY,
    play_count      INTEGER NOT NULL DEFAULT 0,
    last_played_at  TEXT
  );

  -- Every counted play, one row each (see playCountRepository.ts). Syncing
  -- between devices is a union of these rows, so no play is ever lost.
  CREATE TABLE IF NOT EXISTS play_events (
    event_id    TEXT PRIMARY KEY,
    track_id    TEXT NOT NULL,
    device_id   TEXT NOT NULL,
    played_at   TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS play_events_by_track ON play_events (track_id);

  -- Counts from before plays were events, per device. "shared" marks a device
  -- that already synced with Turso: its count was the shared total, so those
  -- devices count once (the highest), the others add up.
  CREATE TABLE IF NOT EXISTS legacy_play_counts (
    device_id       TEXT NOT NULL,
    track_id        TEXT NOT NULL,
    play_count      INTEGER NOT NULL,
    last_played_at  TEXT,
    shared          INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (device_id, track_id)
  );

  -- This device's id and the progress of the sync (what was sent and read).
  CREATE TABLE IF NOT EXISTS sync_state (
    state_key    TEXT PRIMARY KEY,
    state_value  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_preferences (
    preference_key   TEXT PRIMARY KEY,
    preference_value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS queued_tracks (
    position    INTEGER PRIMARY KEY,
    track_id    TEXT NOT NULL,
    added_at    TEXT NOT NULL
  );

  -- Local copy of the library's reference data (see metadataCacheRepository.ts).
  CREATE TABLE IF NOT EXISTS cached_tracks (
    track_id  TEXT PRIMARY KEY,
    payload   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cached_collections (
    collection_id       TEXT PRIMARY KEY,
    kind                TEXT NOT NULL,
    title               TEXT NOT NULL,
    refreshed_at        TEXT NOT NULL,
    -- TIDAL's lastModifiedAt of a playlist when it was copied: an unchanged
    -- playlist is not walked again.
    source_modified_at  TEXT
  );

  -- When the local copy was last refreshed, and last walked in full.
  CREATE TABLE IF NOT EXISTS metadata_cache_state (
    state_key    TEXT PRIMARY KEY,
    state_value  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cached_collection_items (
    collection_id  TEXT NOT NULL,
    position       INTEGER NOT NULL,
    track_id       TEXT NOT NULL,
    item_id        TEXT,
    PRIMARY KEY (collection_id, position)
  );

  CREATE INDEX IF NOT EXISTS cached_collection_items_by_track
    ON cached_collection_items (track_id);

  -- Answers that change slowly (Home rows, the releases feed), kept across
  -- starts so each launch does not ask TIDAL again (see responseCache.ts).
  -- Tracks the app has already shown, for a few days, so a queue restore, the
  -- Favorites list or a second visit to the liked songs does not ask TIDAL for
  -- them again (see trackDetailsCache.ts).
  CREATE TABLE IF NOT EXISTS cached_track_details (
    track_id   TEXT PRIMARY KEY,
    payload    TEXT NOT NULL,
    stored_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cached_responses (
    cache_key   TEXT PRIMARY KEY,
    payload     TEXT NOT NULL,
    stored_at   TEXT NOT NULL
  );
`;

interface MigratableDatabase {
  exec(sql: string): void;
  prepare(sql: string): { all(): unknown[] };
}

// Changes to tables that already exist on the user's disk. Each step checks
// whether it is needed, so running it on every start is safe.
export function migrateDatabase(databaseConnection: MigratableDatabase): void {
  const trackPlayColumns = databaseConnection
    .prepare("PRAGMA table_info(track_plays)")
    .all() as Array<{ name: string }>;
  if (!trackPlayColumns.some((column) => column.name === "baseline_count")) {
    // Level a track enters smart shuffle at (see playCountRepository.ts).
    databaseConnection.exec(
      "ALTER TABLE track_plays ADD COLUMN baseline_count INTEGER NOT NULL DEFAULT 0",
    );
  }

  const cachedCollectionColumns = databaseConnection
    .prepare("PRAGMA table_info(cached_collections)")
    .all() as Array<{ name: string }>;
  if (!cachedCollectionColumns.some((column) => column.name === "source_modified_at")) {
    databaseConnection.exec("ALTER TABLE cached_collections ADD COLUMN source_modified_at TEXT");
  }

  const cachedItemColumns = databaseConnection
    .prepare("PRAGMA table_info(cached_collection_items)")
    .all() as Array<{ name: string }>;
  if (!cachedItemColumns.some((column) => column.name === "item_id")) {
    // TIDAL's id of a playlist row, needed to remove it (null until the
    // playlist is copied again).
    databaseConnection.exec("ALTER TABLE cached_collection_items ADD COLUMN item_id TEXT");
  }
}
