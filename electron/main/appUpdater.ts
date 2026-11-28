import { app } from "electron";
// electron-updater is CommonJS and defines its exports as getters, which a
// named ESM import can not see: take them from the default export.
import electronUpdater, { type AppUpdater as ElectronAppUpdater } from "electron-updater";
import fs from "node:fs";
import path from "node:path";
import type { AppUpdateStatus } from "../../src/types/player";
import {
  initialUpdateStatus,
  isDownloadInProgressOrReady,
  nextUpdateStatus,
  updateSupport,
  type AppUpdateEvent,
  type UpdateSupport,
} from "./appUpdateState";
import type { PreferencesFile } from "./preferencesFile";
import { getPreferences } from "./preferencesRepository";
import { handleTrusted } from "./secureIpc";
import { requireBoolean } from "./validation";

// Automatic updates from the GitHub Releases of the public repo (see the
// `publish` section of electron-builder.yml). The user is asked before anything
// is downloaded; a downloaded update installs on "Restart to update" or when the
// app quits. Only the nsis install (Windows) and the AppImage (Linux) update
// themselves; development builds, the .deb and the portable zip never send a
// request.

export const UPDATER_STATUS_CHANNEL = "updater:status";

const PRERELEASE_PREFERENCE_KEY = "updates.prerelease";
// The first check waits for the window and the playback engine to settle.
const FIRST_CHECK_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

type StatusListener = (status: AppUpdateStatus) => void;

export class AppUpdateService {
  private readonly preferences: PreferencesFile;
  private readonly support: UpdateSupport;
  private readonly listeners = new Set<StatusListener>();
  private updater: ElectronAppUpdater | null = null;
  private currentStatus: AppUpdateStatus;
  private checkTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.preferences = getPreferences();
    this.support = updateSupport({
      isPackaged: app.isPackaged,
      platform: process.platform,
      appImagePath: process.env["APPIMAGE"],
      hasUpdateConfig: fs.existsSync(path.join(process.resourcesPath, "app-update.yml")),
    });
    this.currentStatus = initialUpdateStatus(
      app.getVersion(),
      this.preferences.get(PRERELEASE_PREFERENCE_KEY) === "true",
      this.support,
    );
    if (!this.support.isSupported) {
      console.info(`updater: off (${this.support.reason})`);
    }
  }

  onStatus(listener: StatusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  status(): AppUpdateStatus {
    return this.currentStatus;
  }

  startSchedule(): void {
    if (!this.support.isSupported || this.checkTimer) return;
    setTimeout(() => void this.check(), FIRST_CHECK_DELAY_MS);
    this.checkTimer = setInterval(() => void this.check(), CHECK_INTERVAL_MS);
  }

  async check(): Promise<AppUpdateStatus> {
    const updater = this.activeUpdater();
    if (!updater || isDownloadInProgressOrReady(this.currentStatus)) return this.currentStatus;
    if (this.currentStatus.phase === "checking") return this.currentStatus;
    this.apply({ type: "check-started" });
    try {
      const result = await updater.checkForUpdates();
      // A check skipped by electron-updater emits no event of its own.
      // (Read through status(): the events changed it during the await.)
      if (!result && this.status().phase === "checking") this.apply({ type: "update-not-available" });
    } catch (error) {
      this.apply({ type: "error", message: errorMessage(error) });
    }
    return this.currentStatus;
  }

  async download(): Promise<AppUpdateStatus> {
    const updater = this.activeUpdater();
    const canDownload =
      this.currentStatus.availableVersion !== null &&
      (this.currentStatus.phase === "available" || this.currentStatus.phase === "error");
    if (!updater || !canDownload) return this.currentStatus;
    this.apply({ type: "download-started" });
    // Progress and the end arrive as events; the promise only matters for errors.
    updater.downloadUpdate().catch((error: unknown) => {
      this.apply({ type: "error", message: errorMessage(error) });
    });
    return this.currentStatus;
  }

  install(): void {
    const updater = this.activeUpdater();
    if (!updater || this.currentStatus.phase !== "downloaded") return;
    console.info(`updater: installing ${this.currentStatus.availableVersion} and restarting`);
    // Silent nsis install (Windows) or AppImage swap (Linux), then the new
    // version starts by itself. The AppImage is started with no arguments; its
    // launcher script adds the Chromium flags (scripts/linuxLauncher.mjs).
    updater.quitAndInstall(true, true);
  }

  setPrerelease(allowPrerelease: boolean): AppUpdateStatus {
    this.preferences.set(PRERELEASE_PREFERENCE_KEY, String(allowPrerelease));
    if (this.updater) this.updater.allowPrerelease = allowPrerelease;
    this.apply({ type: "prerelease-changed", allowPrerelease });
    // What is offered depends on the channel: look again with the new one
    // (the status is back to idle unless a download is running or ready).
    if (this.currentStatus.phase === "idle") void this.check();
    return this.currentStatus;
  }

  // electron-updater is only touched when this copy can update: creating it
  // reads app-update.yml and picks the platform's installer.
  private activeUpdater(): ElectronAppUpdater | null {
    if (!this.support.isSupported) return null;
    if (this.updater) return this.updater;
    const updater = electronUpdater.autoUpdater;
    updater.logger = {
      info: (message) => console.info(`updater: ${String(message)}`),
      warn: (message) => console.warn(`updater: ${String(message)}`),
      error: (message) => console.error(`updater: ${String(message)}`),
      debug: () => undefined,
    };
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = true;
    // Set explicitly: electron-updater turns it on by itself when the running
    // version is a pre-release, and turning the beta channel off must win.
    updater.allowPrerelease = this.currentStatus.allowPrerelease;
    updater.on("update-available", (info) => this.apply({ type: "update-available", version: info.version }));
    updater.on("update-not-available", () => this.apply({ type: "update-not-available" }));
    updater.on("download-progress", (progress) =>
      this.apply({ type: "download-progress", percent: progress.percent }),
    );
    updater.on("update-downloaded", (info) => {
      console.info(`updater: ${info.version} downloaded, installs on restart or quit`);
      this.apply({ type: "update-downloaded", version: info.version });
    });
    updater.on("error", (error) => this.apply({ type: "error", message: errorMessage(error) }));
    this.updater = updater;
    return updater;
  }

  private apply(event: AppUpdateEvent): void {
    const next = nextUpdateStatus(this.currentStatus, event, new Date());
    if (next === this.currentStatus) return;
    this.currentStatus = next;
    for (const listener of this.listeners) listener(next);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

let appUpdateService: AppUpdateService | null = null;

export function getAppUpdateService(): AppUpdateService {
  if (!appUpdateService) appUpdateService = new AppUpdateService();
  return appUpdateService;
}

export function registerUpdaterHandlers(): void {
  const service = getAppUpdateService();
  handleTrusted("updater:get-status", () => service.status());
  handleTrusted("updater:check", () => service.check());
  handleTrusted("updater:download", () => service.download());
  handleTrusted("updater:install", () => service.install());
  handleTrusted("updater:set-prerelease", (_event, allowPrerelease) =>
    service.setPrerelease(requireBoolean(allowPrerelease, "beta channel switch")),
  );
}
