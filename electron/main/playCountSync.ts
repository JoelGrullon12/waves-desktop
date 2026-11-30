import type { SyncConfigInfo, SyncConfigResult, SyncProvider, SyncStatus } from "../../src/types/player";
import {
  connectedGoogleAccount,
  connectGoogleAccount,
  disconnectGoogleAccount,
  googleClient,
  onGoogleDisconnected,
} from "./googleAuth";
import { HttpDriveStorage } from "./googleDrive";
import { GoogleDriveSync } from "./googleDriveSync";
import { getPlayCountRepository } from "./playCountRepository";
import { handleTrusted } from "./secureIpc";
import {
  clearTursoSettings,
  createRemoteDatabase,
  resolvedTursoConfig,
  saveTursoSettings,
  TursoSync,
  type RemoteDatabase,
} from "./tursoSync";
import { requireBoolean } from "./validation";

// Which play count sync is active, and the sync:* IPC. Only one runs at a
// time: Turso when a database is set (advanced; TURSO_* in .env always wins),
// otherwise the user's Google Drive when an account is connected, otherwise
// none (everything stays on this device).
//
// Besides the sync at start and the push after each counted play, every
// FULL_SYNC_INTERVAL the other devices' plays are read again.

const FULL_SYNC_INTERVAL_MS = 15 * 60_000;

interface PlayCountSyncService {
  getStatus(): SyncStatus;
  syncEverything(): Promise<SyncStatus>;
  pushTrack(trackId: string): Promise<void>;
  close(): void;
}

let activeService: PlayCountSyncService | null = null;
let activeProvider: SyncProvider = "none";
let periodicSync: ReturnType<typeof setInterval> | null = null;

const DISABLED_STATUS: SyncStatus = {
  isConfigured: false,
  state: "disabled",
  lastSyncedAt: null,
  lastError: null,
  pendingTracks: 0,
  provider: "none",
};

function currentStatus(): SyncStatus {
  return activeService ? { ...activeService.getStatus(), provider: activeProvider } : DISABLED_STATUS;
}

// (Re)creates the active service from the current settings. The first sync
// runs in the background so the window never waits for the network.
async function configurePlayCountSync(): Promise<void> {
  activeService?.close();
  activeService = null;
  activeProvider = "none";
  if (periodicSync) clearInterval(periodicSync);
  periodicSync = null;

  const tursoConfig = resolvedTursoConfig()?.config ?? null;
  const googleAccount = connectedGoogleAccount();
  if (tursoConfig) {
    let remote: RemoteDatabase | null = null;
    try {
      remote = await createRemoteDatabase(tursoConfig);
    } catch (error) {
      console.error(`turso-sync: could not create the client: ${error instanceof Error ? error.message : error}`);
    }
    if (remote) {
      activeService = new TursoSync(remote, getPlayCountRepository(), `turso:${tursoConfig.databaseUrl}`);
      activeProvider = "turso";
    }
  } else if (googleAccount && googleClient()) {
    activeService = new GoogleDriveSync(new HttpDriveStorage(), getPlayCountRepository(), googleAccount.email ?? "google");
    activeProvider = "google-drive";
  }

  if (!activeService) {
    console.info("play-count-sync: off (no Google account or Turso database set up)");
    return;
  }
  console.info(`play-count-sync: using ${activeProvider}`);
  const service = activeService;
  void service.syncEverything();
  periodicSync = setInterval(() => void service.syncEverything(), FULL_SYNC_INTERVAL_MS);
  periodicSync.unref();
}

// Called once at startup, after the local database is open.
export function startPlayCountSync(): Promise<void> {
  // Google stopped accepting the account: fall back to no sync, and the
  // Settings section shows "connect again".
  onGoogleDisconnected(() => void configurePlayCountSync());
  return configurePlayCountSync();
}

export function pushPlayedTrack(trackId: string): void {
  void activeService?.pushTrack(trackId);
}

function syncConfigInfo(): SyncConfigInfo {
  const turso = resolvedTursoConfig();
  return {
    provider: activeProvider,
    source: turso?.source ?? null,
    databaseUrl: turso?.config.databaseUrl ?? null,
    isGoogleAvailable: googleClient() !== null,
    googleAccountEmail: connectedGoogleAccount()?.email ?? null,
  };
}

async function resultWithStatus(): Promise<SyncConfigResult> {
  return { success: true, status: currentStatus() };
}

async function connectGoogle(): Promise<SyncConfigResult> {
  if (resolvedTursoConfig()?.source === "env") {
    return { success: false, error: "TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the .env file are in use." };
  }
  try {
    await connectGoogleAccount();
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
  // One sync at a time: the Google account replaces a Turso database.
  clearTursoSettings();
  await configurePlayCountSync();
  return resultWithStatus();
}

async function disconnectGoogle(deleteCloudCopy: boolean): Promise<SyncConfigResult> {
  if (deleteCloudCopy && connectedGoogleAccount()) {
    try {
      const removed = await new HttpDriveStorage().removeAll();
      console.info(`google-drive-sync: deleted ${removed} file(s) from Google Drive`);
    } catch (error) {
      return {
        success: false,
        error: `Could not delete the copy in Google Drive: ${error instanceof Error ? error.message : error}`,
      };
    }
  }
  await disconnectGoogleAccount();
  await configurePlayCountSync();
  return resultWithStatus();
}

export function registerSyncHandlers(): void {
  handleTrusted("sync:get-status", () => currentStatus());
  handleTrusted("sync:run-now", async () => {
    if (activeService) await activeService.syncEverything();
    return currentStatus();
  });
  handleTrusted("sync:get-config", () => syncConfigInfo());
  handleTrusted("sync:save-config", async (_event, databaseUrl, authToken): Promise<SyncConfigResult> => {
    const saved = await saveTursoSettings(databaseUrl, authToken);
    if (!saved.success) return saved;
    // A Turso database replaces the Google account.
    if (connectedGoogleAccount()) await disconnectGoogleAccount();
    await configurePlayCountSync();
    return resultWithStatus();
  });
  handleTrusted("sync:clear-config", async () => {
    clearTursoSettings();
    await configurePlayCountSync();
    return resultWithStatus();
  });
  handleTrusted("sync:google-connect", () => connectGoogle());
  handleTrusted("sync:google-disconnect", (_event, deleteCloudCopy) =>
    disconnectGoogle(requireBoolean(deleteCloudCopy, "delete cloud copy")),
  );
}
