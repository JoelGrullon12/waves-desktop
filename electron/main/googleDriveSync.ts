import type { SyncStatus } from "../../src/types/player";
import type { PlayCountRepository } from "./playCountRepository";
import { decodeDeviceFile, deviceFileName, deviceIdFromFileName, encodeDeviceFile } from "./playSyncFile";

// Play count sync through the user's own Google Drive: the hidden app data
// folder that only Waves can see (scope drive.appdata). No app or folder of
// Google Drive is needed on the computer; Waves talks to the Drive API itself.
//
// Each device keeps one file there with its own plays (see playSyncFile.ts).
// A sync reads the other devices' files that changed since the last time
// (Drive reports a checksum per file) and writes this device's file when it has
// new plays. Plays are events with ids, so reading a file twice changes
// nothing, and a device that was away for a while simply adds its plays.

export interface DriveFile {
  id: string;
  name: string;
  md5Checksum: string | null;
}

// What the sync needs from Drive; the HTTP version lives in googleDrive.ts.
export interface DriveStorage {
  listFiles(): Promise<DriveFile[]>;
  download(fileId: string): Promise<Buffer>;
  create(name: string, content: Buffer): Promise<DriveFile>;
  update(fileId: string, content: Buffer): Promise<DriveFile>;
}

// Plays are uploaded a little after they are counted, in one write, instead
// of one Drive request per track.
const UPLOAD_DELAY_MS = 60_000;

export class GoogleDriveSync {
  private status: SyncStatus;
  private syncInFlight: Promise<SyncStatus> | null = null;
  private uploadTimer: ReturnType<typeof setTimeout> | null = null;

  // `accountKey` tells Google accounts apart in the bookmarks of what was
  // already read and written.
  constructor(
    private readonly storage: DriveStorage,
    private readonly repository: PlayCountRepository,
    private readonly accountKey: string,
    private readonly uploadDelayMilliseconds = UPLOAD_DELAY_MS,
  ) {
    this.status = { isConfigured: true, state: "idle", lastSyncedAt: null, lastError: null, pendingTracks: 0 };
  }

  close(): void {
    if (this.uploadTimer) clearTimeout(this.uploadTimer);
    this.uploadTimer = null;
  }

  getStatus(): SyncStatus {
    const deviceId = this.repository.deviceId();
    const uploaded = Number(this.repository.syncState(this.stateKey("uploaded-events")) ?? 0);
    const pending = Math.max(0, this.repository.eventsOfDevice(deviceId).length - uploaded);
    return { ...this.status, pendingTracks: pending };
  }

  // Reads what the other devices wrote and writes this device's plays.
  syncEverything(): Promise<SyncStatus> {
    this.syncInFlight ??= this.runSync().finally(() => {
      this.syncInFlight = null;
    });
    return this.syncInFlight;
  }

  // A play was counted: upload soon, together with any others that follow.
  pushTrack(_trackId?: string): Promise<void> {
    if (this.uploadTimer) return Promise.resolve();
    this.uploadTimer = setTimeout(() => {
      this.uploadTimer = null;
      void this.syncEverything();
    }, this.uploadDelayMilliseconds);
    this.uploadTimer.unref?.();
    return Promise.resolve();
  }

  private stateKey(name: string): string {
    return `google-drive:${this.accountKey}:${name}`;
  }

  private async runSync(): Promise<SyncStatus> {
    this.status = { ...this.status, state: "syncing" };
    try {
      const deviceId = this.repository.deviceId();
      const files = await this.storage.listFiles();
      let readPlays = 0;
      let ownFile: DriveFile | null = null;
      for (const file of files) {
        const fileDeviceId = deviceIdFromFileName(file.name);
        if (!fileDeviceId) continue;
        if (fileDeviceId === deviceId) ownFile = file;
        // Unchanged since it was last read (or written by this device).
        if (file.md5Checksum && file.md5Checksum === this.repository.syncState(this.stateKey(`md5:${file.id}`))) {
          continue;
        }
        // This device's own file is read too: a copied database on another
        // machine shares the device id, and its plays must not be overwritten.
        const content = decodeDeviceFile(await this.storage.download(file.id), fileDeviceId);
        readPlays += this.repository.addEvents(content.events);
        this.repository.addLegacyCounts(content.legacy);
        if (file.md5Checksum) this.repository.setSyncState(this.stateKey(`md5:${file.id}`), file.md5Checksum);
      }
      const wrotePlays = await this.uploadOwnFile(deviceId, ownFile);
      this.status = { ...this.status, state: "idle", lastSyncedAt: new Date().toISOString(), lastError: null };
      console.info(`google-drive-sync: read ${readPlays} new plays, ${wrotePlays ? "wrote" : "no change to"} this device's file`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`google-drive-sync: ${message}`);
      this.status = { ...this.status, state: "error", lastError: message };
    }
    return this.getStatus();
  }

  // Writes this device's file when it has plays (or legacy counts) the file
  // does not have yet. Returns whether it wrote.
  private async uploadOwnFile(deviceId: string, existing: DriveFile | null): Promise<boolean> {
    const events = this.repository.eventsOfDevice(deviceId);
    const legacy = this.repository.legacyCounts();
    const signature = `${events.length}:${legacy.length}:${legacy.reduce((sum, row) => sum + row.playCount, 0)}`;
    if (existing && signature === this.repository.syncState(this.stateKey("uploaded-signature"))) return false;
    if (!existing && events.length === 0 && legacy.length === 0) return false;
    const content = encodeDeviceFile({ deviceId, events, legacy });
    const written = existing
      ? await this.storage.update(existing.id, content)
      : await this.storage.create(deviceFileName(deviceId), content);
    if (written.md5Checksum) this.repository.setSyncState(this.stateKey(`md5:${written.id}`), written.md5Checksum);
    this.repository.setSyncState(this.stateKey("uploaded-signature"), signature);
    this.repository.setSyncState(this.stateKey("uploaded-events"), String(events.length));
    return true;
  }
}
