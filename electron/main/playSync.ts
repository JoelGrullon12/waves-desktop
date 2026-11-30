import { randomBytes } from "node:crypto";

// Pure rules of the play-count sync between devices, kept free of database and
// network code so they can be tested on their own.
//
// Every counted play is an event with its own id. Syncing is the union of the
// events of every device: two devices that play the same track while apart
// both keep their plays, and a device that was away for weeks brings its plays
// back when it returns. (The older rule, "the higher count wins", lost plays in
// exactly those cases.)
//
// Counts from before the events existed are kept per device as "legacy" rows.
// The ones of a device that never synced are its own plays and add up. The ones
// of devices that synced with Turso were the shared total already, so among
// those only the highest counts, otherwise the same plays would count twice.

export interface PlayEvent {
  eventId: string;
  trackId: string;
  deviceId: string;
  playedAt: string;
}

export interface LegacyCount {
  deviceId: string;
  trackId: string;
  playCount: number;
  lastPlayedAt: string | null;
  shared: boolean;
}

export interface TrackTotal {
  playCount: number;
  lastPlayedAt: string | null;
}

// The legacy rows read from Turso's old table, written by versions before 0.7.
export const TURSO_V1_DEVICE_ID = "turso-v1";

export function laterOf(left: string | null, right: string | null): string | null {
  if (left === null) return right;
  if (right === null) return left;
  return left >= right ? left : right;
}

// A track's total: its events, plus the legacy counts of the devices that never
// synced, plus the highest legacy count among the devices that did.
export function trackTotal(eventCount: number, lastEventAt: string | null, legacy: LegacyCount[]): TrackTotal {
  let unsharedSum = 0;
  let sharedMaximum = 0;
  let lastPlayedAt = lastEventAt;
  for (const row of legacy) {
    if (row.shared) sharedMaximum = Math.max(sharedMaximum, row.playCount);
    else unsharedSum += row.playCount;
    lastPlayedAt = laterOf(lastPlayedAt, row.lastPlayedAt);
  }
  return { playCount: eventCount + unsharedSum + sharedMaximum, lastPlayedAt };
}

// Two copies of the same device's legacy row (one device's counts never change
// after the migration, but a copy may be older): the higher count and the later
// date win.
export function mergeLegacyCount(local: LegacyCount | undefined, incoming: LegacyCount): LegacyCount {
  if (!local) return incoming;
  return {
    ...local,
    playCount: Math.max(local.playCount, incoming.playCount),
    lastPlayedAt: laterOf(local.lastPlayedAt, incoming.lastPlayedAt),
    shared: local.shared || incoming.shared,
  };
}

export function sameLegacyCount(left: LegacyCount, right: LegacyCount): boolean {
  return (
    left.playCount === right.playCount && left.lastPlayedAt === right.lastPlayedAt && left.shared === right.shared
  );
}

// 72 random bits: unique enough for one person's plays even when two machines
// run from a copied database (and so share a device id).
export function newEventId(random: (size: number) => Buffer = randomBytes): string {
  return random(9).toString("base64url");
}

export function newDeviceId(random: (size: number) => Buffer = randomBytes): string {
  return random(12).toString("base64url");
}

const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const TRACK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
}

// Rows from the cloud are checked before they reach the local database: a
// damaged or foreign row is dropped, not trusted.
export function validPlayEvent(value: Partial<PlayEvent>): PlayEvent | null {
  if (
    typeof value.eventId !== "string" ||
    !EVENT_ID_PATTERN.test(value.eventId) ||
    typeof value.trackId !== "string" ||
    !TRACK_ID_PATTERN.test(value.trackId) ||
    typeof value.deviceId !== "string" ||
    !DEVICE_ID_PATTERN.test(value.deviceId) ||
    !isIsoDate(value.playedAt)
  ) {
    return null;
  }
  return { eventId: value.eventId, trackId: value.trackId, deviceId: value.deviceId, playedAt: value.playedAt };
}

export function validLegacyCount(value: Partial<LegacyCount>): LegacyCount | null {
  if (
    typeof value.deviceId !== "string" ||
    !DEVICE_ID_PATTERN.test(value.deviceId) ||
    typeof value.trackId !== "string" ||
    !TRACK_ID_PATTERN.test(value.trackId) ||
    typeof value.playCount !== "number" ||
    !Number.isInteger(value.playCount) ||
    value.playCount < 0 ||
    (value.lastPlayedAt != null && !isIsoDate(value.lastPlayedAt))
  ) {
    return null;
  }
  return {
    deviceId: value.deviceId,
    trackId: value.trackId,
    playCount: value.playCount,
    lastPlayedAt: value.lastPlayedAt ?? null,
    shared: value.shared === true,
  };
}
