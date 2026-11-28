import type {
  AppUpdateStatus,
  AppUpdateUnsupportedReason,
} from "../../src/types/player";

// Pure part of the updater (appUpdater.ts): whether this copy of the app can
// update itself, and how the status shown in Settings follows electron-updater's
// events. Kept apart so it is unit-tested without Electron.

export type AppUpdateEvent =
  | { type: "check-started" }
  | { type: "update-available"; version: string }
  | { type: "update-not-available" }
  | { type: "download-started" }
  | { type: "download-progress"; percent: number }
  | { type: "update-downloaded"; version: string }
  | { type: "error"; message: string }
  | { type: "prerelease-changed"; allowPrerelease: boolean };

export interface UpdateSupportInput {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  // Set by the AppImage runtime to the path of the running .AppImage.
  appImagePath: string | undefined;
  // resources/app-update.yml, written by electron-builder for nsis and AppImage only.
  hasUpdateConfig: boolean;
}

export type UpdateSupport =
  | { isSupported: true }
  | { isSupported: false; reason: AppUpdateUnsupportedReason };

const MAX_ERROR_LENGTH = 300;

export function updateSupport(input: UpdateSupportInput): UpdateSupport {
  if (!input.isPackaged) return { isSupported: false, reason: "development" };
  // Without APPIMAGE the app runs from the .deb (or an unpacked folder), which
  // electron-updater would try to replace through the system package manager.
  if (input.platform === "linux" && !input.appImagePath) {
    return { isSupported: false, reason: "linux-package" };
  }
  if (!input.hasUpdateConfig) return { isSupported: false, reason: "no-update-config" };
  return { isSupported: true };
}

export function initialUpdateStatus(
  currentVersion: string,
  allowPrerelease: boolean,
  support: UpdateSupport,
): AppUpdateStatus {
  return {
    phase: support.isSupported ? "idle" : "unsupported",
    currentVersion,
    unsupportedReason: support.isSupported ? null : support.reason,
    availableVersion: null,
    downloadPercent: null,
    error: null,
    allowPrerelease,
    checkedAt: null,
  };
}

// While a download runs or waits for the restart, a periodic check must not
// take the offer away from the user.
export function isDownloadInProgressOrReady(status: AppUpdateStatus): boolean {
  return status.phase === "downloading" || status.phase === "downloaded";
}

export function nextUpdateStatus(
  status: AppUpdateStatus,
  event: AppUpdateEvent,
  now: Date,
): AppUpdateStatus {
  if (event.type === "prerelease-changed") return withPrerelease(status, event.allowPrerelease);
  if (status.phase === "unsupported") return status;

  switch (event.type) {
    case "check-started":
      if (isDownloadInProgressOrReady(status)) return status;
      return { ...status, phase: "checking", error: null };
    case "update-available":
      if (isDownloadInProgressOrReady(status)) return status;
      return {
        ...status,
        phase: "available",
        availableVersion: event.version,
        error: null,
        checkedAt: now.toISOString(),
      };
    case "update-not-available":
      if (isDownloadInProgressOrReady(status)) return status;
      return {
        ...status,
        phase: "not-available",
        availableVersion: null,
        error: null,
        checkedAt: now.toISOString(),
      };
    case "download-started":
      if (status.availableVersion === null) return status;
      return { ...status, phase: "downloading", downloadPercent: 0, error: null };
    case "download-progress":
      if (status.phase !== "downloading") return status;
      return { ...status, downloadPercent: clampPercent(event.percent) };
    case "update-downloaded":
      return {
        ...status,
        phase: "downloaded",
        availableVersion: event.version,
        downloadPercent: null,
        error: null,
      };
    case "error":
      // A downloaded update stays installable even if a later check fails.
      if (status.phase === "downloaded") return status;
      return {
        ...status,
        phase: "error",
        downloadPercent: null,
        error: shortErrorMessage(event.message),
      };
  }
}

// Turning the beta channel off drops a pre-release that was only offered (a
// fresh check follows); one already downloaded is still installed.
function withPrerelease(status: AppUpdateStatus, allowPrerelease: boolean): AppUpdateStatus {
  if (status.allowPrerelease === allowPrerelease) return status;
  const changed = { ...status, allowPrerelease };
  if (status.phase === "unsupported" || isDownloadInProgressOrReady(status)) return changed;
  return { ...changed, phase: "idle", availableVersion: null, error: null };
}

function clampPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.min(100, Math.max(0, Math.round(percent)));
}

// electron-updater puts stacks and whole HTTP responses in its messages.
export function shortErrorMessage(message: string): string {
  const firstLine = message.split("\n")[0].trim() || "Unknown update error";
  return firstLine.length > MAX_ERROR_LENGTH
    ? `${firstLine.slice(0, MAX_ERROR_LENGTH - 1)}…`
    : firstLine;
}
