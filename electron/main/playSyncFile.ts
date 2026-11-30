import { gunzipSync, gzipSync } from "node:zlib";
import { validLegacyCount, validPlayEvent, type LegacyCount, type PlayEvent } from "./playSync";

// The file each device keeps in the user's Google Drive (app data folder): its
// own play events and every legacy count it knows. Each device writes only its
// own file and reads everyone else's, so two devices never write the same file
// and nothing needs locking (see googleDriveSync.ts).
//
// Compact on purpose (a year of heavy listening is tens of thousands of plays):
// arrays instead of objects, gzip on top.

export const DEVICE_FILE_PREFIX = "waves-plays-";
export const DEVICE_FILE_SUFFIX = ".json.gz";
const FILE_FORMAT = 1;
// Far above a lifetime of plays; anything bigger is not ours.
const MAX_FILE_BYTES = 50 * 1024 * 1024;

export interface DeviceFile {
  deviceId: string;
  events: PlayEvent[];
  legacy: LegacyCount[];
}

interface DeviceFileJson {
  format: number;
  deviceId: string;
  updatedAt: string;
  // [eventId, trackId, playedAt]
  events: Array<[string, string, string]>;
  // [deviceId, trackId, playCount, lastPlayedAt, shared (1/0)]
  legacy: Array<[string, string, number, string | null, number]>;
}

export function deviceFileName(deviceId: string): string {
  return `${DEVICE_FILE_PREFIX}${deviceId}${DEVICE_FILE_SUFFIX}`;
}

export function deviceIdFromFileName(name: string): string | null {
  if (!name.startsWith(DEVICE_FILE_PREFIX) || !name.endsWith(DEVICE_FILE_SUFFIX)) return null;
  const deviceId = name.slice(DEVICE_FILE_PREFIX.length, -DEVICE_FILE_SUFFIX.length);
  return /^[A-Za-z0-9_-]{1,64}$/.test(deviceId) ? deviceId : null;
}

export function encodeDeviceFile(file: DeviceFile, updatedAt: Date = new Date()): Buffer {
  const json: DeviceFileJson = {
    format: FILE_FORMAT,
    deviceId: file.deviceId,
    updatedAt: updatedAt.toISOString(),
    events: file.events.map((event) => [event.eventId, event.trackId, event.playedAt]),
    legacy: file.legacy.map((row) => [row.deviceId, row.trackId, row.playCount, row.lastPlayedAt, row.shared ? 1 : 0]),
  };
  return gzipSync(Buffer.from(JSON.stringify(json), "utf8"));
}

// Everything in the file is checked: a damaged row is dropped, a file that is
// not ours (wrong format, wrong device) is refused as a whole.
export function decodeDeviceFile(content: Buffer, expectedDeviceId: string): DeviceFile {
  if (content.length > MAX_FILE_BYTES) throw new Error("The sync file is too large.");
  const parsed = JSON.parse(gunzipSync(content, { maxOutputLength: MAX_FILE_BYTES }).toString("utf8")) as Partial<
    DeviceFileJson
  >;
  if (parsed.format !== FILE_FORMAT) throw new Error(`Unknown sync file format ${String(parsed.format)}.`);
  if (parsed.deviceId !== expectedDeviceId) throw new Error("The sync file belongs to another device.");
  const events = (Array.isArray(parsed.events) ? parsed.events : []).flatMap((entry) => {
    if (!Array.isArray(entry)) return [];
    const event = validPlayEvent({
      eventId: entry[0],
      trackId: entry[1],
      deviceId: expectedDeviceId,
      playedAt: entry[2],
    });
    return event ? [event] : [];
  });
  const legacy = (Array.isArray(parsed.legacy) ? parsed.legacy : []).flatMap((entry) => {
    if (!Array.isArray(entry)) return [];
    const row = validLegacyCount({
      deviceId: entry[0],
      trackId: entry[1],
      playCount: entry[2],
      lastPlayedAt: entry[3],
      shared: entry[4] === 1,
    });
    return row ? [row] : [];
  });
  return { deviceId: expectedDeviceId, events, legacy };
}
