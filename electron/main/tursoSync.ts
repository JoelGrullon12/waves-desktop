import type { Client, InStatement } from "@libsql/client";
import type { SyncStatus } from "../../src/types/player";
import { readAppSecrets, updateAppSecrets } from "./appSecrets";
import type { PlayCountRepository } from "./playCountRepository";
import {
  TURSO_V1_DEVICE_ID,
  validLegacyCount,
  validPlayEvent,
  type LegacyCount,
  type PlayEvent,
} from "./playSync";
import { parseTursoConfig, resolveTursoConfig, type TursoConfig } from "./validation";

// Cloud copy of the play counts (Turso / libSQL), so they follow the user
// across devices. It is an advanced option in Settings (or TURSO_* in .env
// during development); the default sync is the user's Google Drive. Everything
// keeps working without it: with no database set, or with no network, plays
// are only stored locally and are sent at the next successful sync.
//
// What travels are the play events and the legacy counts (see playSync.ts).
// Both remote tables only ever grow, so a sync is: read what the cloud got
// since the last time, send what this device got since the last time. Each
// side keeps a bookmark (a row id) of how far it read or sent.

// Overridable so automated checks can use throwaway tables instead of the
// real ones.
const TABLE_PREFIX = /^[a-z_]{1,40}$/.test(process.env["WAVES_SYNC_TABLE"] ?? "")
  ? (process.env["WAVES_SYNC_TABLE"] as string)
  : null;
const EVENTS_TABLE = TABLE_PREFIX ? `${TABLE_PREFIX}_events` : "play_events";
const LEGACY_TABLE = TABLE_PREFIX ? `${TABLE_PREFIX}_legacy` : "legacy_play_counts";
// Written by versions before 0.7 (one row per track, the higher count won).
// Read only, as the legacy counts of a "device" that was the shared total.
const VERSION_ONE_TABLE = TABLE_PREFIX ?? "track_plays";
const REMOTE_WRITE_BATCH = 200;
const REMOTE_READ_PAGE = 5000;

// The two calls the sync needs from the libSQL client.
export type RemoteDatabase = Pick<Client, "execute" | "batch"> & Partial<Pick<Client, "close">>;

function insertEventStatement(event: PlayEvent): InStatement {
  return {
    sql: `INSERT OR IGNORE INTO ${EVENTS_TABLE} (event_id, track_id, device_id, played_at) VALUES (?, ?, ?, ?)`,
    args: [event.eventId, event.trackId, event.deviceId, event.playedAt],
  };
}

function upsertLegacyStatement(row: LegacyCount): InStatement {
  return {
    sql: `INSERT INTO ${LEGACY_TABLE} (device_id, track_id, play_count, last_played_at, shared)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(device_id, track_id) DO UPDATE SET
            play_count = MAX(play_count, excluded.play_count),
            last_played_at = CASE
              WHEN last_played_at IS NULL THEN excluded.last_played_at
              WHEN excluded.last_played_at IS NULL THEN last_played_at
              ELSE MAX(last_played_at, excluded.last_played_at)
            END,
            shared = MAX(shared, excluded.shared)`,
    args: [row.deviceId, row.trackId, row.playCount, row.lastPlayedAt, row.shared ? 1 : 0],
  };
}

export class TursoSync {
  private status: SyncStatus;
  private isSchemaReady = false;
  private fullSyncInFlight: Promise<SyncStatus> | null = null;
  private pushInFlight: Promise<void> | null = null;

  // `databaseKey` tells databases apart in the bookmarks: pointing the app at
  // another database starts reading and sending from the beginning.
  constructor(
    private readonly remote: RemoteDatabase | null,
    private readonly repository: PlayCountRepository,
    private readonly databaseKey = "turso",
  ) {
    this.status = {
      isConfigured: remote !== null,
      state: remote ? "idle" : "disabled",
      lastSyncedAt: null,
      lastError: null,
      pendingTracks: 0,
    };
  }

  // Called when the settings change and a new service replaces this one.
  close(): void {
    this.remote?.close?.();
  }

  getStatus(): SyncStatus {
    return {
      ...this.status,
      pendingTracks: this.remote ? this.repository.countEventsAfter(this.pushedRowId()) : 0,
    };
  }

  // Reads everything new in the cloud and sends everything new here.
  syncEverything(): Promise<SyncStatus> {
    if (!this.remote) return Promise.resolve(this.getStatus());
    this.fullSyncInFlight ??= this.runFullSync(this.remote).finally(() => {
      this.fullSyncInFlight = null;
    });
    return this.fullSyncInFlight;
  }

  // Sends the plays counted since the last push. Never throws: a failure
  // leaves them pending for the next attempt.
  async pushTrack(_trackId?: string): Promise<void> {
    if (!this.remote) return;
    const remote = this.remote;
    // One push at a time, or two would send the same events.
    const previous = this.pushInFlight ?? Promise.resolve();
    const next = previous.then(async () => {
      try {
        await this.ensureSchema(remote);
        await this.pushEvents(remote);
        this.markSynced();
      } catch (error) {
        this.markFailed(error);
      }
    });
    this.pushInFlight = next.finally(() => {
      if (this.pushInFlight === next) this.pushInFlight = null;
    });
    await next;
  }

  private async runFullSync(remote: RemoteDatabase): Promise<SyncStatus> {
    this.status = { ...this.status, state: "syncing" };
    try {
      await this.ensureSchema(remote);
      const pulledEvents = await this.pullEvents(remote);
      const pulledLegacy = this.repository.addLegacyCounts([
        ...(await this.readLegacy(remote)),
        ...(await this.readVersionOneRows(remote)),
      ]);
      const pushedEvents = await this.pushEvents(remote);
      await this.pushLegacyOnce(remote);
      this.markSynced();
      console.info(
        `turso-sync: read ${pulledEvents} new plays and ${pulledLegacy} older counts, sent ${pushedEvents} plays`,
      );
    } catch (error) {
      this.markFailed(error);
    }
    return this.getStatus();
  }

  private stateKey(name: string): string {
    return `${this.databaseKey}:${name}`;
  }

  private pushedRowId(): number {
    return Number(this.repository.syncState(this.stateKey("sent-local-rowid")) ?? 0);
  }

  private async ensureSchema(remote: RemoteDatabase): Promise<void> {
    if (this.isSchemaReady) return;
    await remote.batch(
      [
        `CREATE TABLE IF NOT EXISTS ${EVENTS_TABLE} (
           event_id   TEXT PRIMARY KEY,
           track_id   TEXT NOT NULL,
           device_id  TEXT NOT NULL,
           played_at  TEXT NOT NULL
         )`,
        `CREATE TABLE IF NOT EXISTS ${LEGACY_TABLE} (
           device_id       TEXT NOT NULL,
           track_id        TEXT NOT NULL,
           play_count      INTEGER NOT NULL,
           last_played_at  TEXT,
           shared          INTEGER NOT NULL DEFAULT 0,
           PRIMARY KEY (device_id, track_id)
         )`,
      ],
      "write",
    );
    this.isSchemaReady = true;
  }

  // New events of the cloud, read in pages after the bookmark.
  private async pullEvents(remote: RemoteDatabase): Promise<number> {
    let afterRowId = Number(this.repository.syncState(this.stateKey("read-remote-rowid")) ?? 0);
    let added = 0;
    for (;;) {
      const result = await remote.execute({
        sql: `SELECT rowid, event_id, track_id, device_id, played_at FROM ${EVENTS_TABLE}
              WHERE rowid > ? ORDER BY rowid LIMIT ?`,
        args: [afterRowId, REMOTE_READ_PAGE],
      });
      if (result.rows.length === 0) break;
      const events = result.rows.flatMap((row) => {
        const event = validPlayEvent({
          eventId: String(row["event_id"]),
          trackId: String(row["track_id"]),
          deviceId: String(row["device_id"]),
          playedAt: String(row["played_at"]),
        });
        return event ? [event] : [];
      });
      added += this.repository.addEvents(events);
      afterRowId = Number(result.rows[result.rows.length - 1]["rowid"]);
      this.repository.setSyncState(this.stateKey("read-remote-rowid"), String(afterRowId));
      if (result.rows.length < REMOTE_READ_PAGE) break;
    }
    return added;
  }

  // Every event stored here since the bookmark, including those that came
  // from the cloud (sending them again is harmless: the cloud ignores known
  // ids), so a device that brought plays from Google Drive shares them too.
  private async pushEvents(remote: RemoteDatabase): Promise<number> {
    let sent = 0;
    for (;;) {
      const batch = this.repository.eventsAfter(this.pushedRowId(), REMOTE_WRITE_BATCH);
      if (batch.length === 0) return sent;
      await remote.batch(
        batch.map(({ event }) => insertEventStatement(event)),
        "write",
      );
      sent += batch.length;
      this.repository.setSyncState(this.stateKey("sent-local-rowid"), String(batch[batch.length - 1].rowId));
    }
  }

  private async readLegacy(remote: RemoteDatabase): Promise<LegacyCount[]> {
    const result = await remote.execute(
      `SELECT device_id, track_id, play_count, last_played_at, shared FROM ${LEGACY_TABLE}`,
    );
    return result.rows.flatMap((row) => {
      const legacy = validLegacyCount({
        deviceId: String(row["device_id"]),
        trackId: String(row["track_id"]),
        playCount: Number(row["play_count"]),
        lastPlayedAt: row["last_played_at"] == null ? null : String(row["last_played_at"]),
        shared: Number(row["shared"]) === 1,
      });
      return legacy ? [legacy] : [];
    });
  }

  // The table of versions before 0.7, if this database has one: its counts
  // were the shared total of the devices that synced.
  private async readVersionOneRows(remote: RemoteDatabase): Promise<LegacyCount[]> {
    const exists = await remote.execute({
      sql: "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
      args: [VERSION_ONE_TABLE],
    });
    if (exists.rows.length === 0) return [];
    const result = await remote.execute(
      `SELECT track_id, play_count, last_played_at FROM ${VERSION_ONE_TABLE} WHERE play_count > 0`,
    );
    return result.rows.flatMap((row) => {
      const legacy = validLegacyCount({
        deviceId: TURSO_V1_DEVICE_ID,
        trackId: String(row["track_id"]),
        playCount: Number(row["play_count"]),
        lastPlayedAt: row["last_played_at"] == null ? null : String(row["last_played_at"]),
        shared: true,
      });
      return legacy ? [legacy] : [];
    });
  }

  // The legacy rows never change after the migration; they are sent once per
  // database (all that this device knows, so counts that arrived from Google
  // Drive reach Turso too).
  private async pushLegacyOnce(remote: RemoteDatabase): Promise<void> {
    if (this.repository.syncState(this.stateKey("sent-legacy-at"))) return;
    const rows = this.repository.legacyCounts().filter((row) => row.deviceId !== TURSO_V1_DEVICE_ID);
    for (let start = 0; start < rows.length; start += REMOTE_WRITE_BATCH) {
      await remote.batch(rows.slice(start, start + REMOTE_WRITE_BATCH).map(upsertLegacyStatement), "write");
    }
    this.repository.setSyncState(this.stateKey("sent-legacy-at"), new Date().toISOString());
  }

  private markSynced(): void {
    this.status = {
      ...this.status,
      state: "idle",
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    };
  }

  private markFailed(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`turso-sync: ${message}`);
    this.status = { ...this.status, state: "error", lastError: message };
  }
}

export function resolvedTursoConfig() {
  return resolveTursoConfig(process.env, readAppSecrets());
}

// Whether this device syncs with Turso (read before the play counts are moved
// to play events, see preparePlayCounts).
export function isTursoConfigured(): boolean {
  return resolvedTursoConfig() !== null;
}

// Uses the HTTP client (`@libsql/client/web`): it needs no native module, so
// it works inside Electron on every platform without a rebuild.
export async function createRemoteDatabase(config: TursoConfig): Promise<RemoteDatabase> {
  const { createClient } = await import("@libsql/client/web");
  return createClient({ url: config.databaseUrl, authToken: config.authToken });
}

// Checks that the database answers before the settings are kept, so a typo
// shows up at once instead of as a failed sync later.
export async function saveTursoSettings(
  databaseUrl: unknown,
  authToken: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  if (resolvedTursoConfig()?.source === "env") {
    return { success: false, error: "TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the .env file are in use." };
  }
  let config: TursoConfig;
  try {
    config = parseTursoConfig(databaseUrl, authToken);
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
  let probe: RemoteDatabase | null = null;
  try {
    probe = await createRemoteDatabase(config);
    await probe.execute("SELECT 1");
  } catch (error) {
    return { success: false, error: `Could not reach the database: ${error instanceof Error ? error.message : error}` };
  } finally {
    probe?.close?.();
  }
  updateAppSecrets({ tursoDatabaseUrl: config.databaseUrl, tursoAuthToken: config.authToken });
  return { success: true };
}

export function clearTursoSettings(): void {
  updateAppSecrets({ tursoDatabaseUrl: null, tursoAuthToken: null });
}
