import { describe, expect, it } from "vitest";
import type { AppUpdateStatus } from "../../src/types/player";
import {
  initialUpdateStatus,
  nextUpdateStatus,
  shortErrorMessage,
  updateSupport,
  type AppUpdateEvent,
} from "./appUpdateState";

const NOW = new Date("2026-11-28T12:00:00.000Z");
const SUPPORTED = { isSupported: true } as const;

function statusAfter(events: AppUpdateEvent[], start?: AppUpdateStatus): AppUpdateStatus {
  return events.reduce(
    (status, event) => nextUpdateStatus(status, event, NOW),
    start ?? initialUpdateStatus("0.6.0", false, SUPPORTED),
  );
}

describe("updateSupport", () => {
  const packagedWindows = {
    isPackaged: true,
    platform: "win32" as const,
    appImagePath: undefined,
    hasUpdateConfig: true,
  };

  it("supports the nsis install and the AppImage", () => {
    expect(updateSupport(packagedWindows)).toEqual({ isSupported: true });
    expect(
      updateSupport({ ...packagedWindows, platform: "linux", appImagePath: "/apps/waves.AppImage" }),
    ).toEqual({ isSupported: true });
  });

  it("refuses development, the .deb and builds without app-update.yml", () => {
    expect(updateSupport({ ...packagedWindows, isPackaged: false })).toEqual({
      isSupported: false,
      reason: "development",
    });
    expect(updateSupport({ ...packagedWindows, platform: "linux" })).toEqual({
      isSupported: false,
      reason: "linux-package",
    });
    expect(updateSupport({ ...packagedWindows, hasUpdateConfig: false })).toEqual({
      isSupported: false,
      reason: "no-update-config",
    });
  });
});

describe("nextUpdateStatus", () => {
  it("follows a check, a download and the restart offer", () => {
    expect(statusAfter([{ type: "check-started" }]).phase).toBe("checking");
    const available = statusAfter([
      { type: "check-started" },
      { type: "update-available", version: "0.6.1" },
    ]);
    expect(available).toMatchObject({
      phase: "available",
      availableVersion: "0.6.1",
      checkedAt: NOW.toISOString(),
    });
    const downloading = statusAfter(
      [{ type: "download-started" }, { type: "download-progress", percent: 41.7 }],
      available,
    );
    expect(downloading).toMatchObject({ phase: "downloading", downloadPercent: 42 });
    expect(statusAfter([{ type: "update-downloaded", version: "0.6.1" }], downloading)).toMatchObject({
      phase: "downloaded",
      availableVersion: "0.6.1",
      downloadPercent: null,
    });
  });

  it("reports when there is nothing new", () => {
    expect(statusAfter([{ type: "check-started" }, { type: "update-not-available" }])).toMatchObject({
      phase: "not-available",
      availableVersion: null,
      checkedAt: NOW.toISOString(),
    });
  });

  it("keeps a running or finished download when a periodic check runs", () => {
    const downloaded = statusAfter([
      { type: "update-available", version: "0.6.1" },
      { type: "download-started" },
      { type: "update-downloaded", version: "0.6.1" },
    ]);
    for (const event of [
      { type: "check-started" },
      { type: "update-not-available" },
      { type: "update-available", version: "0.6.2" },
      { type: "error", message: "net::ERR_INTERNET_DISCONNECTED" },
    ] as AppUpdateEvent[]) {
      expect(nextUpdateStatus(downloaded, event, NOW)).toBe(downloaded);
    }
  });

  it("keeps the offered version after a failed download so it can be retried", () => {
    const failed = statusAfter([
      { type: "update-available", version: "0.6.1" },
      { type: "download-started" },
      { type: "error", message: "sha512 checksum mismatch\n    at stack line" },
    ]);
    expect(failed).toMatchObject({
      phase: "error",
      availableVersion: "0.6.1",
      downloadPercent: null,
      error: "sha512 checksum mismatch",
    });
    expect(statusAfter([{ type: "download-started" }], failed).phase).toBe("downloading");
  });

  it("ignores a download start with nothing offered and progress outside a download", () => {
    const idle = initialUpdateStatus("0.6.0", false, SUPPORTED);
    expect(nextUpdateStatus(idle, { type: "download-started" }, NOW)).toBe(idle);
    expect(nextUpdateStatus(idle, { type: "download-progress", percent: 50 }, NOW)).toBe(idle);
  });

  it("drops an offered version when the beta channel changes, but not a downloaded one", () => {
    const offered = statusAfter([{ type: "update-available", version: "0.6.1-beta.1" }], {
      ...initialUpdateStatus("0.6.0", true, SUPPORTED),
    });
    expect(statusAfter([{ type: "prerelease-changed", allowPrerelease: false }], offered)).toMatchObject({
      phase: "idle",
      availableVersion: null,
      allowPrerelease: false,
    });
    const downloaded = statusAfter(
      [{ type: "download-started" }, { type: "update-downloaded", version: "0.6.1-beta.1" }],
      offered,
    );
    expect(statusAfter([{ type: "prerelease-changed", allowPrerelease: false }], downloaded)).toMatchObject({
      phase: "downloaded",
      availableVersion: "0.6.1-beta.1",
      allowPrerelease: false,
    });
  });

  it("only records the beta switch when updates are unsupported", () => {
    const unsupported = initialUpdateStatus("0.6.0", false, {
      isSupported: false,
      reason: "development",
    });
    expect(unsupported).toMatchObject({ phase: "unsupported", unsupportedReason: "development" });
    expect(nextUpdateStatus(unsupported, { type: "check-started" }, NOW)).toBe(unsupported);
    expect(
      nextUpdateStatus(unsupported, { type: "prerelease-changed", allowPrerelease: true }, NOW),
    ).toMatchObject({ phase: "unsupported", allowPrerelease: true });
  });
});

describe("shortErrorMessage", () => {
  it("keeps the first line and bounds its length", () => {
    expect(shortErrorMessage("first\nsecond")).toBe("first");
    expect(shortErrorMessage("")).toBe("Unknown update error");
    expect(shortErrorMessage("x".repeat(400))).toHaveLength(300);
  });
});
