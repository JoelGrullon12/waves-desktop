import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeDeviceFile, deviceFileName, deviceIdFromFileName, encodeDeviceFile } from "./playSyncFile";

const FILE = {
  deviceId: "desk-1",
  events: [
    { eventId: "e1", trackId: "100", deviceId: "desk-1", playedAt: "2026-11-01T10:00:00.000Z" },
    { eventId: "e2", trackId: "200", deviceId: "desk-1", playedAt: "2026-11-02T10:00:00.000Z" },
  ],
  legacy: [
    { deviceId: "desk-1", trackId: "100", playCount: 7, lastPlayedAt: "2026-10-01T00:00:00.000Z", shared: true },
    { deviceId: "laptop", trackId: "300", playCount: 2, lastPlayedAt: null, shared: false },
  ],
};

describe("device sync file", () => {
  it("round-trips the events and legacy counts", () => {
    expect(decodeDeviceFile(encodeDeviceFile(FILE), "desk-1")).toEqual(FILE);
  });

  it("refuses a file of another device or format", () => {
    expect(() => decodeDeviceFile(encodeDeviceFile(FILE), "laptop")).toThrow(/another device/);
    const foreign = gzipSync(Buffer.from(JSON.stringify({ format: 9, deviceId: "desk-1" })));
    expect(() => decodeDeviceFile(foreign, "desk-1")).toThrow(/format/);
  });

  it("drops damaged rows and keeps the rest", () => {
    const damaged = gzipSync(
      Buffer.from(
        JSON.stringify({
          format: 1,
          deviceId: "desk-1",
          events: [["e1", "100", "2026-11-01T10:00:00.000Z"], ["e2", "../etc", "2026-11-01"], "junk"],
          legacy: [["desk-1", "100", -3, null, 0]],
        }),
      ),
    );
    const decoded = decodeDeviceFile(damaged, "desk-1");
    expect(decoded.events.map((event) => event.eventId)).toEqual(["e1"]);
    expect(decoded.legacy).toEqual([]);
  });

  it("names files by device and reads the device back", () => {
    expect(deviceFileName("desk-1")).toBe("waves-plays-desk-1.json.gz");
    expect(deviceIdFromFileName("waves-plays-desk-1.json.gz")).toBe("desk-1");
    expect(deviceIdFromFileName("other.txt")).toBeNull();
    expect(deviceIdFromFileName("waves-plays-../x.json.gz")).toBeNull();
  });
});
