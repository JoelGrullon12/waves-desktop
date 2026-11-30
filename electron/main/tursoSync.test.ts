import { createClient, type Client } from "@libsql/client";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./database", () => ({ getDatabase: () => null }));
vi.mock("./secureIpc", () => ({ handleTrusted: () => undefined }));
vi.mock("./appSecrets", () => ({ readAppSecrets: () => ({}), updateAppSecrets: () => undefined }));

import { DATABASE_SCHEMA, migrateDatabase } from "./databaseSchema";
import { PlayCountRepository } from "./playCountRepository";
import { TursoSync } from "./tursoSync";

// A second device is simulated with its own local database syncing against
// the same in-memory "cloud".
function createDevice(remote: Client | null): { repository: PlayCountRepository; sync: TursoSync } {
  const databaseConnection = new DatabaseSync(":memory:");
  databaseConnection.exec(DATABASE_SCHEMA);
  migrateDatabase(databaseConnection);
  const repository = new PlayCountRepository(databaseConnection);
  return { repository, sync: new TursoSync(remote, repository) };
}

let remote: Client;

beforeEach(() => {
  remote = createClient({ url: ":memory:" });
});

async function cloudCount(table: string, where = ""): Promise<number> {
  const result = await remote.execute(`SELECT COUNT(*) AS total FROM ${table} ${where}`);
  return Number(result.rows[0]["total"]);
}

describe("TursoSync", () => {
  it("stays disabled and harmless without a cloud database", async () => {
    const device = createDevice(null);
    device.repository.incrementPlayCount("a");
    await device.sync.pushTrack("a");
    expect((await device.sync.syncEverything()).state).toBe("disabled");
    expect(device.sync.getStatus().isConfigured).toBe(false);
  });

  it("carries plays from one device to another", async () => {
    const desktop = createDevice(remote);
    desktop.repository.incrementPlayCount("a", new Date("2026-11-01T10:00:00Z"));
    desktop.repository.incrementPlayCount("a", new Date("2026-11-02T10:00:00Z"));
    expect((await desktop.sync.syncEverything()).state).toBe("idle");

    const laptop = createDevice(remote);
    await laptop.sync.syncEverything();
    expect(laptop.repository.playCounts(["a"]).get("a")).toBe(2);
    expect(laptop.repository.lastPlayedAt("a")).toBe("2026-11-02T10:00:00.000Z");
  });

  it("adds up the plays two devices made while apart", async () => {
    const desktop = createDevice(remote);
    const laptop = createDevice(remote);
    for (let count = 0; count < 3; count++) desktop.repository.incrementPlayCount("a");
    for (let count = 0; count < 2; count++) laptop.repository.incrementPlayCount("a");
    await desktop.sync.syncEverything();
    await laptop.sync.syncEverything();
    await desktop.sync.syncEverything();
    expect(desktop.repository.playCounts(["a"]).get("a")).toBe(5);
    expect(laptop.repository.playCounts(["a"]).get("a")).toBe(5);
  });

  it("pushes each counted play and reads only what is new", async () => {
    const desktop = createDevice(remote);
    const laptop = createDevice(remote);
    await desktop.sync.syncEverything();
    desktop.repository.incrementPlayCount("a");
    await desktop.sync.pushTrack("a");
    expect(desktop.sync.getStatus().pendingTracks).toBe(0);
    await laptop.sync.syncEverything();
    await laptop.sync.syncEverything();
    expect(laptop.repository.playCounts(["a"]).get("a")).toBe(1);
    // Sending back an event read from the cloud does not duplicate it.
    expect(await cloudCount("play_events")).toBe(1);
  });

  it("keeps a failed play pending and sends it at the next sync", async () => {
    const failing = {
      execute: () => Promise.reject(new Error("offline")),
      batch: () => Promise.reject(new Error("offline")),
    } as unknown as Client;
    const databaseConnection = new DatabaseSync(":memory:");
    databaseConnection.exec(DATABASE_SCHEMA);
    migrateDatabase(databaseConnection);
    const repository = new PlayCountRepository(databaseConnection);

    const offline = new TursoSync(failing, repository);
    repository.incrementPlayCount("a");
    await offline.pushTrack("a");
    expect(offline.getStatus()).toMatchObject({ state: "error", lastError: "offline", pendingTracks: 1 });

    const online = new TursoSync(remote, repository);
    await online.syncEverything();
    expect(await cloudCount("play_events", "WHERE track_id = 'a'")).toBe(1);
    expect(online.getStatus().pendingTracks).toBe(0);
  });

  it("shares the counts from before play events: summed when unshared, once when they were Turso's total", async () => {
    // Two devices that synced through the old table, and one that never synced.
    await remote.execute(
      "CREATE TABLE track_plays (track_id TEXT PRIMARY KEY, play_count INTEGER, baseline_count INTEGER, last_played_at TEXT)",
    );
    await remote.execute("INSERT INTO track_plays VALUES ('a', 10, 0, '2026-11-01T00:00:00.000Z')");
    const synced = createDevice(remote);
    synced.repository.addLegacyCounts([
      { deviceId: synced.repository.deviceId(), trackId: "a", playCount: 10, lastPlayedAt: null, shared: true },
    ]);
    const lonely = createDevice(remote);
    lonely.repository.addLegacyCounts([
      { deviceId: lonely.repository.deviceId(), trackId: "a", playCount: 4, lastPlayedAt: null, shared: false },
    ]);

    await synced.sync.syncEverything();
    await lonely.sync.syncEverything();
    await synced.sync.syncEverything();
    expect(synced.repository.playCounts(["a"]).get("a")).toBe(14);
    expect(lonely.repository.playCounts(["a"]).get("a")).toBe(14);
  });

  it("does not upload tracks that were only registered", async () => {
    const desktop = createDevice(remote);
    desktop.repository.registerTracks(["never", "played"]);
    desktop.repository.incrementPlayCount("played");
    await desktop.sync.syncEverything();
    const cloud = await remote.execute("SELECT DISTINCT track_id FROM play_events");
    expect(cloud.rows.map((row) => row["track_id"])).toEqual(["played"]);
  });
});
