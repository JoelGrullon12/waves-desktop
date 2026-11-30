import type { DatabaseSync } from "node:sqlite";
import type { PlayedTrack } from "../../src/types/player";
import { getDatabase } from "./database";
import {
  mergeLegacyCount,
  newDeviceId,
  newEventId,
  sameLegacyCount,
  trackTotal,
  type LegacyCount,
  type PlayEvent,
} from "./playSync";
import { handleTrusted } from "./secureIpc";
import { smartShuffleOrder } from "./smartShuffle";
import { requireNumberInRange, requireResourceId, requireResourceIdList } from "./validation";

// A whole liked library can be shuffled at once.
const MAX_SHUFFLED_TRACKS = 20_000;
const MAX_TOP_PLAYED = 500;
const MAX_STATS_WINDOW_DAYS = 3650;
// SQLite limits the number of `?` in one statement.
const SQL_PARAMETER_BATCH = 500;

// How many times each track was really played, plus the level it entered
// smart shuffle at.
//
// Every counted play is a row of `play_events` (with this device's id), and
// the counts from before that are rows of `legacy_play_counts`; both arrive
// from other devices through the sync (see playSync.ts). `track_plays` keeps
// the resulting total of each track, so smart shuffle, top played and
// Favorites read one row per track.
//
// `play_count` only ever counts real plays. `baseline_count` exists because a
// track added to a well-worn playlist would otherwise start at zero and be
// picked first until it caught up with everything else (hundreds of plays).
// The first time a track is seen it gets a baseline (see registerTracks), so
// it joins the rotation at a typical level instead. Smart shuffle orders by
// `play_count + baseline_count`.
export class PlayCountRepository {
  constructor(private readonly databaseConnection: DatabaseSync) {}

  // Median level of the whole library; 0 while it is empty.
  libraryMedianLevel(): number {
    const { total } = this.databaseConnection
      .prepare("SELECT COUNT(*) AS total FROM track_plays")
      .get() as { total: number };
    if (total === 0) return 0;
    const row = this.databaseConnection
      .prepare(
        `SELECT play_count + baseline_count AS level FROM track_plays
         ORDER BY level LIMIT 1 OFFSET ?`,
      )
      .get(Math.floor((total - 1) / 2)) as { level: number };
    return row.level;
  }

  // Called with a whole list about to be shuffled. Tracks of the list not seen
  // before get their baseline: the median level of the tracks of this same
  // list that are already known, so a newcomer to an established playlist
  // joins at the level of its neighbors.
  //
  // When most of the list is new there is no "established" level to join: the
  // list itself is being seen for the first time, and giving it a baseline
  // taken from a handful of known tracks would erase the difference between
  // those (really played) and the rest (never played). Then everything new
  // starts at 0.
  registerTracks(trackIds: string[]): void {
    const uniqueIds = [...new Set(trackIds)];
    const knownLevels = this.shuffleLevels(uniqueIds);
    const newIds = uniqueIds.filter((trackId) => !knownLevels.has(trackId));
    if (newIds.length === 0) return;
    const isEstablishedList = knownLevels.size >= newIds.length;
    const baseline = isEstablishedList ? medianOf([...knownLevels.values()]) : 0;
    this.insertTracks(newIds, baseline);
  }

  private insertTracks(trackIds: string[], baseline: number): void {
    const insert = this.databaseConnection.prepare(
      "INSERT OR IGNORE INTO track_plays (track_id, play_count, baseline_count) VALUES (?, 0, ?)",
    );
    this.databaseConnection.exec("BEGIN");
    try {
      for (const trackId of trackIds) insert.run(trackId, baseline);
      this.databaseConnection.exec("COMMIT");
    } catch (error) {
      this.databaseConnection.exec("ROLLBACK");
      throw error;
    }
  }

  // Counts one real play and returns the track's new play count.
  incrementPlayCount(trackId: string, playedAt: Date = new Date()): number {
    this.databaseConnection
      .prepare("INSERT INTO play_events (event_id, track_id, device_id, played_at) VALUES (?, ?, ?, ?)")
      .run(newEventId(), trackId, this.deviceId(), playedAt.toISOString());
    this.recomputeTotals([trackId]);
    return this.playCounts([trackId]).get(trackId) ?? 0;
  }

  // This installation's id, made the first time it is needed. A database
  // copied to another machine keeps it; event ids stay unique anyway.
  deviceId(): string {
    const stored = this.syncState("device-id");
    if (stored) return stored;
    const deviceId = newDeviceId();
    this.setSyncState("device-id", deviceId);
    return deviceId;
  }

  syncState(stateKey: string): string | null {
    const row = this.databaseConnection
      .prepare("SELECT state_value FROM sync_state WHERE state_key = ?")
      .get(stateKey) as { state_value: string } | undefined;
    return row?.state_value ?? null;
  }

  setSyncState(stateKey: string, stateValue: string): void {
    this.databaseConnection
      .prepare(
        `INSERT INTO sync_state (state_key, state_value) VALUES (?, ?)
         ON CONFLICT(state_key) DO UPDATE SET state_value = excluded.state_value`,
      )
      .run(stateKey, stateValue);
  }

  // Once, on the first start of a version with play events: the counts kept
  // so far become this device's legacy rows. `isShared` says whether this
  // device synced with Turso, in which case its counts were the shared total
  // (see playSync.ts). Returns how many tracks were moved.
  importLegacyCounts(isShared: boolean): number {
    if (this.syncState("legacy-imported-at")) return 0;
    const deviceId = this.deviceId();
    let imported = 0;
    this.inTransaction(() => {
      const result = this.databaseConnection
        .prepare(
          `INSERT OR IGNORE INTO legacy_play_counts (device_id, track_id, play_count, last_played_at, shared)
           SELECT ?, track_id, play_count, last_played_at, ? FROM track_plays WHERE play_count > 0`,
        )
        .run(deviceId, isShared ? 1 : 0);
      imported = Number(result.changes);
      this.setSyncState("legacy-imported-at", new Date().toISOString());
    });
    return imported;
  }

  // Events stored after `afterRowId` (any device), oldest first, with the
  // local row id the sync uses as a bookmark of what it already sent.
  eventsAfter(afterRowId: number, limit: number): Array<{ rowId: number; event: PlayEvent }> {
    const rows = this.databaseConnection
      .prepare(
        `SELECT rowid, event_id, track_id, device_id, played_at FROM play_events
         WHERE rowid > ? ORDER BY rowid LIMIT ?`,
      )
      .all(afterRowId, limit) as Array<{
      rowid: number;
      event_id: string;
      track_id: string;
      device_id: string;
      played_at: string;
    }>;
    return rows.map((row) => ({
      rowId: Number(row.rowid),
      event: { eventId: row.event_id, trackId: row.track_id, deviceId: row.device_id, playedAt: row.played_at },
    }));
  }

  countEventsAfter(afterRowId: number): number {
    const row = this.databaseConnection
      .prepare("SELECT COUNT(*) AS total FROM play_events WHERE rowid > ?")
      .get(afterRowId) as { total: number };
    return Number(row.total);
  }

  eventsOfDevice(deviceId: string): PlayEvent[] {
    const rows = this.databaseConnection
      .prepare("SELECT event_id, track_id, played_at FROM play_events WHERE device_id = ? ORDER BY rowid")
      .all(deviceId) as Array<{ event_id: string; track_id: string; played_at: string }>;
    return rows.map((row) => ({ eventId: row.event_id, trackId: row.track_id, deviceId, playedAt: row.played_at }));
  }

  legacyCounts(): LegacyCount[] {
    const rows = this.databaseConnection
      .prepare("SELECT device_id, track_id, play_count, last_played_at, shared FROM legacy_play_counts")
      .all() as unknown as LegacyRecord[];
    return rows.map(legacyCountFromRecord);
  }

  // Events from other devices (or this one, read back from the cloud). Known
  // ones are ignored; returns how many were new.
  addEvents(events: PlayEvent[]): number {
    if (events.length === 0) return 0;
    const insert = this.databaseConnection.prepare(
      "INSERT OR IGNORE INTO play_events (event_id, track_id, device_id, played_at) VALUES (?, ?, ?, ?)",
    );
    const changedTracks = new Set<string>();
    let insertedCount = 0;
    this.inTransaction(() => {
      for (const event of events) {
        const result = insert.run(event.eventId, event.trackId, event.deviceId, event.playedAt);
        if (Number(result.changes) === 0) continue;
        insertedCount += 1;
        changedTracks.add(event.trackId);
      }
    });
    this.recomputeTotals([...changedTracks]);
    return insertedCount;
  }

  // Legacy rows of other devices; returns how many changed anything.
  addLegacyCounts(rows: LegacyCount[]): number {
    if (rows.length === 0) return 0;
    const select = this.databaseConnection.prepare(
      `SELECT device_id, track_id, play_count, last_played_at, shared FROM legacy_play_counts
       WHERE device_id = ? AND track_id = ?`,
    );
    const upsert = this.databaseConnection.prepare(
      `INSERT INTO legacy_play_counts (device_id, track_id, play_count, last_played_at, shared)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(device_id, track_id) DO UPDATE SET
         play_count = excluded.play_count, last_played_at = excluded.last_played_at, shared = excluded.shared`,
    );
    const changedTracks = new Set<string>();
    let changedRows = 0;
    this.inTransaction(() => {
      for (const incoming of rows) {
        const record = select.get(incoming.deviceId, incoming.trackId) as LegacyRecord | undefined;
        const local = record ? legacyCountFromRecord(record) : undefined;
        const merged = mergeLegacyCount(local, incoming);
        if (local && sameLegacyCount(local, merged)) continue;
        upsert.run(merged.deviceId, merged.trackId, merged.playCount, merged.lastPlayedAt, merged.shared ? 1 : 0);
        changedTracks.add(merged.trackId);
        changedRows += 1;
      }
    });
    this.recomputeTotals([...changedTracks]);
    return changedRows;
  }

  // Writes each track's total (events + legacy, see playSync.ts) into
  // track_plays. A track first seen through the sync joins smart shuffle at the
  // library's median level, like a track first seen by a play.
  private recomputeTotals(trackIds: string[]): void {
    if (trackIds.length === 0) return;
    const knownLevels = this.shuffleLevels(trackIds);
    const unknownIds = [...new Set(trackIds)].filter((trackId) => !knownLevels.has(trackId));
    if (unknownIds.length > 0) this.insertTracks(unknownIds, this.libraryMedianLevel());
    const eventTotals = this.databaseConnection.prepare(
      "SELECT COUNT(*) AS total, MAX(played_at) AS last_played_at FROM play_events WHERE track_id = ?",
    );
    const legacyRows = this.databaseConnection.prepare(
      `SELECT device_id, track_id, play_count, last_played_at, shared FROM legacy_play_counts
       WHERE track_id = ?`,
    );
    const update = this.databaseConnection.prepare(
      "UPDATE track_plays SET play_count = ?, last_played_at = ? WHERE track_id = ?",
    );
    this.inTransaction(() => {
      for (const trackId of new Set(trackIds)) {
        const events = eventTotals.get(trackId) as { total: number; last_played_at: string | null };
        const legacy = (legacyRows.all(trackId) as unknown as LegacyRecord[]).map(legacyCountFromRecord);
        const total = trackTotal(Number(events.total), events.last_played_at, legacy);
        update.run(total.playCount, total.lastPlayedAt, trackId);
      }
    });
  }

  private inTransaction(work: () => void): void {
    this.databaseConnection.exec("BEGIN");
    try {
      work();
      this.databaseConnection.exec("COMMIT");
    } catch (error) {
      this.databaseConnection.exec("ROLLBACK");
      throw error;
    }
  }

  playCounts(trackIds: string[]): Map<string, number> {
    const counts = new Map<string, number>();
    this.forEachRow(trackIds, "track_id, play_count", (row) =>
      counts.set(row["track_id"] as string, row["play_count"] as number),
    );
    return counts;
  }

  shuffleLevels(trackIds: string[]): Map<string, number> {
    const levels = new Map<string, number>();
    this.forEachRow(trackIds, "track_id, play_count + baseline_count AS level", (row) =>
      levels.set(row["track_id"] as string, row["level"] as number),
    );
    return levels;
  }

  // Most played tracks, optionally only those played since `since`.
  topPlayed(limit: number, since: Date | null): PlayedTrack[] {
    const rows = this.databaseConnection
      .prepare(
        `SELECT track_id, play_count, last_played_at FROM track_plays
         WHERE play_count > 0 AND (? IS NULL OR last_played_at >= ?)
         ORDER BY play_count DESC, last_played_at DESC LIMIT ?`,
      )
      .all(since?.toISOString() ?? null, since?.toISOString() ?? null, limit) as Array<{
      track_id: string;
      play_count: number;
      last_played_at: string | null;
    }>;
    return rows.map((row) => ({
      trackId: row.track_id,
      playCount: row.play_count,
      lastPlayedAt: row.last_played_at,
    }));
  }

  // When the track was last played on any device (null if never).
  lastPlayedAt(trackId: string): string | null {
    const row = this.databaseConnection
      .prepare("SELECT last_played_at FROM track_plays WHERE track_id = ?")
      .get(trackId) as { last_played_at: string | null } | undefined;
    return row?.last_played_at ?? null;
  }

  // The ids in smart-shuffle order; tracks seen for the first time are
  // registered (and get their baseline) on the way.
  smartShuffle(trackIds: string[]): string[] {
    this.registerTracks(trackIds);
    return smartShuffleOrder(trackIds, this.shuffleLevels(trackIds));
  }

  private forEachRow(
    trackIds: string[],
    columns: string,
    visit: (row: Record<string, unknown>) => void,
  ): void {
    const uniqueIds = [...new Set(trackIds)];
    for (let start = 0; start < uniqueIds.length; start += SQL_PARAMETER_BATCH) {
      const batch = uniqueIds.slice(start, start + SQL_PARAMETER_BATCH);
      const placeholders = batch.map(() => "?").join(", ");
      const rows = this.databaseConnection
        .prepare(`SELECT ${columns} FROM track_plays WHERE track_id IN (${placeholders})`)
        .all(...batch) as Array<Record<string, unknown>>;
      rows.forEach(visit);
    }
  }
}

interface LegacyRecord {
  device_id: string;
  track_id: string;
  play_count: number;
  last_played_at: string | null;
  shared: number;
}

function legacyCountFromRecord(record: LegacyRecord): LegacyCount {
  return {
    deviceId: record.device_id,
    trackId: record.track_id,
    playCount: Number(record.play_count),
    lastPlayedAt: record.last_played_at,
    shared: Number(record.shared) === 1,
  };
}

// Lower median, so a list of two levels joins at the lower one.
function medianOf(levels: number[]): number {
  if (levels.length === 0) return 0;
  const sorted = [...levels].sort((left, right) => left - right);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

let playCountRepository: PlayCountRepository | null = null;

export function getPlayCountRepository(): PlayCountRepository {
  playCountRepository ??= new PlayCountRepository(getDatabase());
  return playCountRepository;
}

// Called once at startup, before any play can be counted: moves the counts of
// earlier versions into this device's legacy rows (see importLegacyCounts).
export function preparePlayCounts(isSharedThroughTurso: boolean): void {
  const imported = getPlayCountRepository().importLegacyCounts(isSharedThroughTurso);
  if (imported > 0) {
    console.info(
      `play-counts: kept ${imported} track counts from before play events` +
        (isSharedThroughTurso ? " (shared through Turso)" : ""),
    );
  }
}

// Set by the cloud sync, which wants to hear about every counted play.
let onPlayCounted: ((trackId: string) => void) | null = null;

export function setPlayCountedListener(listener: (trackId: string) => void): void {
  onPlayCounted = listener;
}

export function registerStatsHandlers(): void {
  handleTrusted("stats:increment-play-count", (_event, trackId) => {
    const validTrackId = requireResourceId(trackId, "track id");
    const playCount = getPlayCountRepository().incrementPlayCount(validTrackId);
    onPlayCounted?.(validTrackId);
    return playCount;
  });
  handleTrusted("stats:get-smart-shuffle-order", (_event, trackIds) =>
    getPlayCountRepository().smartShuffle(
      requireResourceIdList(trackIds, "track ids", MAX_SHUFFLED_TRACKS),
    ),
  );
  handleTrusted("stats:get-play-counts", (_event, trackIds) =>
    Object.fromEntries(
      getPlayCountRepository().playCounts(
        requireResourceIdList(trackIds, "track ids", MAX_SHUFFLED_TRACKS),
      ),
    ),
  );
  handleTrusted("stats:get-top-played", (_event, limit, withinDays) => {
    const days =
      withinDays == null
        ? null
        : requireNumberInRange(withinDays, "day window", 1, MAX_STATS_WINDOW_DAYS);
    const since = days == null ? null : new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    return getPlayCountRepository().topPlayed(
      requireNumberInRange(limit, "limit", 1, MAX_TOP_PLAYED),
      since,
    );
  });
}
