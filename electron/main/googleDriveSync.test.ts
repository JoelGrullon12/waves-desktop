import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./database", () => ({ getDatabase: () => null }));
vi.mock("./secureIpc", () => ({ handleTrusted: () => undefined }));

import { DATABASE_SCHEMA, migrateDatabase } from "./databaseSchema";
import { GoogleDriveSync, type DriveFile, type DriveStorage } from "./googleDriveSync";
import { PlayCountRepository } from "./playCountRepository";

// The app data folder of one Google account, in memory.
class FakeDrive implements DriveStorage {
  readonly files = new Map<string, { name: string; content: Buffer }>();
  downloads = 0;
  private nextId = 1;

  private describe(id: string): DriveFile {
    const file = this.files.get(id)!;
    return { id, name: file.name, md5Checksum: createHash("md5").update(file.content).digest("hex") };
  }

  listFiles(): Promise<DriveFile[]> {
    return Promise.resolve([...this.files.keys()].map((id) => this.describe(id)));
  }

  download(fileId: string): Promise<Buffer> {
    this.downloads += 1;
    return Promise.resolve(this.files.get(fileId)!.content);
  }

  create(name: string, content: Buffer): Promise<DriveFile> {
    const id = `file-${this.nextId++}`;
    this.files.set(id, { name, content });
    return Promise.resolve(this.describe(id));
  }

  update(fileId: string, content: Buffer): Promise<DriveFile> {
    this.files.set(fileId, { name: this.files.get(fileId)!.name, content });
    return Promise.resolve(this.describe(fileId));
  }
}

function createDevice(drive: FakeDrive) {
  const databaseConnection = new DatabaseSync(":memory:");
  databaseConnection.exec(DATABASE_SCHEMA);
  migrateDatabase(databaseConnection);
  const repository = new PlayCountRepository(databaseConnection);
  return { repository, databaseConnection, sync: new GoogleDriveSync(drive, repository, "me@example.com", 10) };
}

let drive: FakeDrive;

beforeEach(() => {
  drive = new FakeDrive();
});

describe("GoogleDriveSync", () => {
  it("adds up the plays two computers made while apart", async () => {
    const desktop = createDevice(drive);
    const laptop = createDevice(drive);
    for (let count = 0; count < 3; count++) desktop.repository.incrementPlayCount("a");
    for (let count = 0; count < 2; count++) laptop.repository.incrementPlayCount("a");
    await desktop.sync.syncEverything();
    await laptop.sync.syncEverything();
    await desktop.sync.syncEverything();
    expect(desktop.repository.playCounts(["a"]).get("a")).toBe(5);
    expect(laptop.repository.playCounts(["a"]).get("a")).toBe(5);
    expect(drive.files.size).toBe(2);
  });

  it("only downloads files that changed and only writes when there is something new", async () => {
    const desktop = createDevice(drive);
    const laptop = createDevice(drive);
    laptop.repository.incrementPlayCount("a");
    await laptop.sync.syncEverything();
    await desktop.sync.syncEverything();
    const downloadsAfterFirstRead = drive.downloads;
    await desktop.sync.syncEverything();
    expect(drive.downloads).toBe(downloadsAfterFirstRead);
    const laptopFile = [...drive.files.values()][0].content;
    await laptop.sync.syncEverything();
    expect([...drive.files.values()][0].content).toBe(laptopFile);
  });

  it("brings back the plays of a computer that was away for a while", async () => {
    const desktop = createDevice(drive);
    const laptop = createDevice(drive);
    await laptop.sync.syncEverything();
    for (let count = 0; count < 4; count++) desktop.repository.incrementPlayCount("a");
    await desktop.sync.syncEverything();
    // The laptop plays offline for days, then syncs again.
    laptop.repository.incrementPlayCount("a");
    laptop.repository.incrementPlayCount("b");
    await laptop.sync.syncEverything();
    await desktop.sync.syncEverything();
    expect(desktop.repository.playCounts(["a", "b"])).toEqual(new Map([["a", 5], ["b", 1]]));
  });

  it("shares the legacy counts: summed for devices that never synced", async () => {
    const desktop = createDevice(drive);
    const laptop = createDevice(drive);
    desktop.repository.addLegacyCounts([
      { deviceId: desktop.repository.deviceId(), trackId: "a", playCount: 6, lastPlayedAt: null, shared: false },
    ]);
    laptop.repository.addLegacyCounts([
      { deviceId: laptop.repository.deviceId(), trackId: "a", playCount: 3, lastPlayedAt: null, shared: false },
    ]);
    await desktop.sync.syncEverything();
    await laptop.sync.syncEverything();
    await desktop.sync.syncEverything();
    expect(desktop.repository.playCounts(["a"]).get("a")).toBe(9);
    expect(laptop.repository.playCounts(["a"]).get("a")).toBe(9);
  });

  it("does not lose plays of two machines that share a device id (a copied database)", async () => {
    const original = createDevice(drive);
    original.repository.deviceId();
    const copy = createDevice(drive);
    copy.repository.setSyncState("device-id", original.repository.deviceId());
    original.repository.incrementPlayCount("a");
    copy.repository.incrementPlayCount("a");
    await original.sync.syncEverything();
    await copy.sync.syncEverything();
    await original.sync.syncEverything();
    expect(original.repository.playCounts(["a"]).get("a")).toBe(2);
    expect(copy.repository.playCounts(["a"]).get("a")).toBe(2);
  });

  it("uploads a little after a play is counted, and reports it as pending until then", async () => {
    vi.useFakeTimers();
    try {
      const desktop = createDevice(drive);
      desktop.repository.incrementPlayCount("a");
      await desktop.sync.pushTrack("a");
      expect(desktop.sync.getStatus().pendingTracks).toBe(1);
      expect(drive.files.size).toBe(0);
      await vi.advanceTimersByTimeAsync(10);
      expect(drive.files.size).toBe(1);
      expect(desktop.sync.getStatus().pendingTracks).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports a failure and keeps the plays for the next try", async () => {
    const desktop = createDevice(drive);
    desktop.repository.incrementPlayCount("a");
    vi.spyOn(drive, "listFiles").mockRejectedValueOnce(new Error("offline"));
    expect(await desktop.sync.syncEverything()).toMatchObject({ state: "error", lastError: "offline", pendingTracks: 1 });
    expect(await desktop.sync.syncEverything()).toMatchObject({ state: "idle", pendingTracks: 0 });
  });
});
